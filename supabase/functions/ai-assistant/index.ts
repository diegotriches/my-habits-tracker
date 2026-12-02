// supabase/functions/ai-assistant/index.ts
//
// Funções de IA do app, com o Claude (Anthropic):
//
// - feature 'insights': recebe o resumo das últimas semanas dos hábitos
//   (montado no app por `utils/aiInsights.ts`) e devolve observações.
// - feature 'habit_draft': recebe a descrição de um hábito em texto livre e
//   devolve os campos do formulário de criação (normalizados no app por
//   `utils/aiHabitDraft.ts`; o usuário revisa antes de salvar).
//
// A chave da Anthropic fica só aqui, no segredo ANTHROPIC_API_KEY do
// Supabase — dentro do app, qualquer um a extrairia do APK. Cada pedido
// consome a cota diária do usuário (tabela ai_usage, migration
// 20261202120000_ai_usage.sql); falha da IA devolve a vez.
//
// Respostas de erro: { error, code }, com code em
// quota_exceeded | refused | invalid_input | ai_unavailable | not_configured
// (o app traduz em utils/aiErrors.ts).
//
// Segredo:  npx supabase secrets set ANTHROPIC_API_KEY=<chave> --project-ref <ref>
// Deploy:   npx supabase functions deploy ai-assistant --project-ref <ref> --use-api

import { createClient } from 'jsr:@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk@1.16.0';

const MODEL = 'claude-opus-5-5';

/** Pedidos por usuário e dia (fuso de São Paulo). */
const DAILY_LIMITS = { insights: 5, habit_draft: 20 } as const;
type Feature = keyof typeof DAILY_LIMITS;

const MAX_TEXT_LENGTH = 300;
const MAX_PAYLOAD_CHARS = 60_000;

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const fail = (code: string, error: string, status: number) => json({ error, code }, status);

// ---------------------------------------------------------------------------
// Prompts e formatos de resposta
// ---------------------------------------------------------------------------

const INSIGHTS_SYSTEM = `Você é o assistente de um app de rastreamento de hábitos. Recebe, em JSON, um resumo das últimas semanas de cada hábito do usuário, já contado pelo app, e escreve observações úteis sobre ele. Escreva em português do Brasil, num tom encorajador e direto, sem julgar.

Como ler os dados:
- today: a data de hoje. weeks: uma entrada por semana, de domingo a sábado. daysDone = dias feitos; target = dias exigidos na semana (null quando a meta não é semanal, ex.: "10x por mês"); partial = semana em andamento ou semana em que o hábito foi criado — não trate como falha.
- type "negative": hábito a evitar. Marcar significa que o usuário conseguiu evitar, ou seja, é bom.
- numericGoal: meta numérica por dia. Nesses hábitos daysDone conta só os dias em que o valor foi atingido, e numericDaysLogged conta os dias com algum registro.
- weekdayDone: dias feitos por dia da semana no período, de domingo a sábado.
- Hábitos criados há poucos dias (createdAt) ainda não têm histórico para conclusões firmes.

Responda com:
- summary: uma ou duas frases sobre o período como um todo.
- insights: de 2 a 5 observações, as mais úteis primeiro. kind "positive" para o que vai bem; "attention" para o que está caindo ou abaixo da meta; "suggestion" para um ajuste concreto (ex.: aproveitar o dia da semana mais forte, reduzir uma meta que não está sendo alcançada, retomar um hábito parado). habit = o nome exato do hábito, ou null se a observação for geral. title curto, de até 8 palavras. detail com uma ou duas frases que citam os números que sustentam a observação.

Baseie-se só nos dados recebidos e não invente causas que eles não mostram. Não dê conselhos médicos.`;

const INSIGHTS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'insights'],
  properties: {
    summary: { type: 'string' },
    insights: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'habit', 'title', 'detail'],
        properties: {
          kind: { type: 'string', enum: ['positive', 'attention', 'suggestion'] },
          habit: { anyOf: [{ type: 'string' }, { type: 'null' }] },
          title: { type: 'string' },
          detail: { type: 'string' },
        },
      },
    },
  },
};

const DRAFT_SYSTEM = `Você converte a descrição de um hábito, escrita pelo usuário de um app de hábitos, nos campos do formulário de criação.

- name: nome curto do hábito, com até 50 caracteres e inicial maiúscula (ex.: "Beber água", "Ler", "Correr").
- description: um detalhe útil que não coube no nome, ou null.
- type: "negative" quando o hábito é parar ou evitar algo (ex.: "parar de fumar", "não comer doce"); nesse caso o nome diz o que evitar ("Não fumar"). Nos demais, "positive".
- schedule.kind: "daily" (todo dia, ou quando nada foi dito); "specific_days" quando dias da semana são citados, com days usando 0 = domingo até 6 = sábado ("dias úteis" = 1 a 5, "fim de semana" = 0 e 6); "times_per_week" ou "times_per_month" para uma quantidade de vezes sem dias fixos, com times = quantas vezes. Deixe days vazio e times null quando não se aplicarem.
- target: meta numérica por dia, quando há uma quantidade a atingir no dia (ex.: "2 litros", "30 minutos", "10 páginas"). unit precisa ser uma das unidades permitidas; converta se preciso ("meia hora" = 30 minutos, "1h" = 1 horas). null quando não há quantidade diária.
- reminders: horários de lembrete citados, no formato HH:MM de 24 horas ("9h" = "09:00", "8 da noite" = "20:00"). Lista vazia se nenhum foi citado.
- understood: false quando o texto não descreve um hábito; nesse caso preencha os outros campos com valores mínimos.`;

function draftSchema(units: string[]) {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['understood', 'name', 'description', 'type', 'schedule', 'target', 'reminders'],
    properties: {
      understood: { type: 'boolean' },
      name: { type: 'string' },
      description: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      type: { type: 'string', enum: ['positive', 'negative'] },
      schedule: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'days', 'times'],
        properties: {
          kind: {
            type: 'string',
            enum: ['daily', 'specific_days', 'times_per_week', 'times_per_month'],
          },
          days: { type: 'array', items: { type: 'integer' } },
          times: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
        },
      },
      target: {
        anyOf: [
          { type: 'null' },
          {
            type: 'object',
            additionalProperties: false,
            required: ['value', 'unit'],
            properties: {
              value: { type: 'number' },
              unit: { type: 'string', enum: units },
            },
          },
        ],
      },
      reminders: { type: 'array', items: { type: 'string' } },
    },
  };
}

// ---------------------------------------------------------------------------
// Validação da entrada
// ---------------------------------------------------------------------------

type Job = {
  feature: Feature;
  system: string;
  userContent: string;
  schema: Record<string, unknown>;
  effort: 'low' | 'medium';
};

/** Monta o pedido à IA a partir do corpo recebido, ou null se for inválido. */
function parseRequest(body: unknown): Job | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;

  if (b.feature === 'insights') {
    const payload = b.payload as Record<string, unknown> | undefined;
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.habits)) return null;
    if (payload.habits.length === 0 || payload.habits.length > 30) return null;
    const serialized = JSON.stringify(payload);
    if (serialized.length > MAX_PAYLOAD_CHARS) return null;
    return {
      feature: 'insights',
      system: INSIGHTS_SYSTEM,
      userContent: serialized,
      schema: INSIGHTS_SCHEMA,
      effort: 'medium',
    };
  }

  if (b.feature === 'habit_draft') {
    const text = typeof b.text === 'string' ? b.text.trim() : '';
    if (!text || text.length > MAX_TEXT_LENGTH) return null;
    const units = Array.isArray(b.units) ? b.units : [];
    const validUnits =
      units.length > 0 &&
      units.length <= 30 &&
      units.every((u) => typeof u === 'string' && u.length > 0 && u.length <= 20);
    if (!validUnits) return null;
    return {
      feature: 'habit_draft',
      system: DRAFT_SYSTEM,
      userContent: `Unidades permitidas: ${units.join(', ')}\n\nDescrição do hábito:\n${text}`,
      schema: draftSchema(units as string[]),
      effort: 'low',
    };
  }

  return null;
}

// ---------------------------------------------------------------------------

// Um minuto por tentativa, uma nova tentativa: cabe no limite de tempo da
// Edge Function.
const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
const anthropic = apiKey ? new Anthropic({ apiKey, timeout: 60_000, maxRetries: 1 }) : null;

Deno.serve(async (req) => {
  if (req.method !== 'POST') return fail('invalid_input', 'Método não permitido', 405);
  if (!anthropic) return fail('not_configured', 'ANTHROPIC_API_KEY não configurada', 500);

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

  try {
    const response = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      // Se o modelo recusar por engano, o próprio servidor tenta o modelo
      // reserva recomendado, na mesma chamada.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: job.system,
      output_config: {
        effort: job.effort,
        format: { type: 'json_schema', schema: job.schema },
      },
      messages: [{ role: 'user', content: job.userContent }],
    });

    if (response.stop_reason === 'refusal') {
      await refund();
      return fail('refused', 'A IA recusou o pedido', 422);
    }
    const text = response.content.find((b) => b.type === 'text');
    if (response.stop_reason !== 'end_turn' || !text || text.type !== 'text') {
      console.error('Resposta incompleta da IA', user.id, response.stop_reason);
      await refund();
      return fail('ai_unavailable', 'Resposta incompleta da IA', 502);
    }

    const result = JSON.parse(text.text);
    return json({ result, remaining: Math.max(0, limit - used) }, 200);
  } catch (error) {
    console.error('Erro ao chamar a IA', user.id, job.feature, error);
    await refund();
    return fail('ai_unavailable', 'Falha ao chamar a IA', 502);
  }
});
