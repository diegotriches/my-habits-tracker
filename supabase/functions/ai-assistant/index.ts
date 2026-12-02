// supabase/functions/ai-assistant/index.ts
//
// Funções de IA do app:
//
// - feature 'insights': recebe o resumo das últimas semanas dos hábitos
//   (montado no app por `utils/aiInsights.ts`) e devolve observações.
// - feature 'habit_insights': o mesmo, para um hábito só (tela de detalhes),
//   com mais semanas e a sequência atual.
// - feature 'habit_draft': recebe a descrição de um hábito em texto livre e
//   devolve os campos do formulário de criação (normalizados no app por
//   `utils/aiHabitDraft.ts`; o usuário revisa antes de salvar).
//
// O provedor (Google Gemini — padrão —, Anthropic Claude ou OpenAI) e as
// chaves ficam só aqui, nos segredos da função (ver providers.ts) — dentro
// do app, qualquer um extrairia a chave do APK. Cada pedido consome a cota
// diária do usuário (tabela ai_usage, migration 20261202120000_ai_usage.sql);
// falha da IA devolve a vez.
//
// Resposta: { result, remaining, provider }. Erros: { error, code }, com code
// em quota_exceeded | refused | invalid_input | ai_unavailable |
// not_configured (o app traduz em utils/aiErrors.ts).
//
// Segredos:  npx supabase secrets set GEMINI_API_KEY=<chave> --project-ref <ref>
//            (opcional) AI_PROVIDER=claude|openai, com ANTHROPIC_API_KEY ou OPENAI_API_KEY
// Deploy:    npx supabase functions deploy ai-assistant --project-ref <ref> --use-api

import { createClient } from 'jsr:@supabase/supabase-js@2';
import { providerFromEnv } from './providers.ts';
import { DAILY_LIMITS, parseRequest } from './request.ts';

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const fail = (code: string, error: string, status: number) => json({ error, code }, status);

const provider = providerFromEnv(Deno.env);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return fail('invalid_input', 'Método não permitido', 405);
  if (!provider) return fail('not_configured', 'Provedor de IA não configurado', 500);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ error: 'Não autenticado' }, 401);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // Quem chama vem do token da sessão, nunca de um id enviado no corpo.
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();
  if (userError || !user) return json({ error: 'Sessão inválida' }, 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('invalid_input', 'Corpo inválido', 400);
  }
  const job = parseRequest(body);
  if (!job) return fail('invalid_input', 'Pedido inválido', 400);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const limit = DAILY_LIMITS[job.feature];
  const { data: used, error: quotaError } = await admin.rpc('consume_ai_quota', {
    p_user_id: user.id,
    p_feature: job.feature,
    p_limit: limit,
  });
  if (quotaError) {
    console.error('Erro ao consumir cota de IA', user.id, quotaError);
    return fail('ai_unavailable', 'Falha ao verificar a cota', 500);
  }
  if (used === null) return fail('quota_exceeded', 'Limite diário atingido', 429);

  const refund = async () => {
    const { error } = await admin.rpc('refund_ai_quota', {
      p_user_id: user.id,
      p_feature: job.feature,
    });
    if (error) console.error('Erro ao devolver cota de IA', user.id, error);
  };

  const outcome = await provider.call({
    system: job.system,
    userContent: job.userContent,
    schema: job.schema,
    schemaName: job.schemaName,
    effort: job.effort,
  });
  if (!outcome.ok) {
    console.error('IA não respondeu', user.id, job.feature, provider.name, outcome.detail);
    await refund();
    return outcome.reason === 'refused'
      ? fail('refused', 'A IA recusou o pedido', 422)
      : fail('ai_unavailable', 'Falha ao chamar a IA', 502);
  }

  let result: unknown;
  try {
    result = JSON.parse(outcome.text);
  } catch {
    console.error('JSON inválido da IA', user.id, job.feature, provider.name);
    await refund();
    return fail('ai_unavailable', 'Resposta inválida da IA', 502);
  }
  return json({ result, remaining: Math.max(0, limit - used), provider: provider.label }, 200);
});
