// supabase/functions/ai-assistant/providers.ts
//
// Provedores de IA da função ai-assistant. O ativo vem do segredo
// AI_PROVIDER ('gemini' — padrão —, 'claude' ou 'openai'), cada um com a sua
// chave (GEMINI_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY). AI_MODEL,
// opcional, troca o modelo padrão do provedor.
//
// Os três recebem o mesmo pedido (instruções, texto e JSON schema) e
// devolvem o texto JSON da resposta, ou dizem se a IA recusou ou falhou.
// Trocar de provedor é só mudar o segredo: o app não muda.

import Anthropic from 'npm:@anthropic-ai/sdk@1.16.0';

export type ProviderName = 'gemini' | 'claude' | 'openai';

export interface AiCall {
  system: string;
  userContent: string;
  schema: Record<string, unknown>;
  /** Nome do formato (a OpenAI exige um). */
  schemaName: string;
  /** Quanto o modelo raciocina: 'low' para extração, 'medium' para análise. */
  effort: 'low' | 'medium';
}

export type AiOutcome =
  | { ok: true; text: string }
  | { ok: false; reason: 'refused' | 'failed'; detail: string };

export interface Provider {
  name: ProviderName;
  /** Nome mostrado no app ("Gerada por ..."). */
  label: string;
  model: string;
  call(request: AiCall): Promise<AiOutcome>;
}

const TIMEOUT_MS = 60_000;

const failed = (detail: string): AiOutcome => ({ ok: false, reason: 'failed', detail });
const refused = (detail: string): AiOutcome => ({ ok: false, reason: 'refused', detail });

// ---------------------------------------------------------------------------
// Google Gemini (padrão: tem nível gratuito)
// ---------------------------------------------------------------------------

function gemini(apiKey: string, model: string): Provider {
  return {
    name: 'gemini',
    label: 'Google Gemini',
    model,
    async call(request) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(TIMEOUT_MS),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: request.system }] },
            contents: [{ role: 'user', parts: [{ text: request.userContent }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              responseJsonSchema: request.schema,
              thinkingConfig: { thinkingLevel: request.effort },
              maxOutputTokens: 16000,
            },
          }),
        }
      );
      // 429 no nível gratuito: limite do projeto (dividido entre todos os usuários).
      if (!res.ok) return failed(`HTTP ${res.status}: ${(await res.text()).slice(0, 500)}`);

      const data = await res.json();
      if (data.promptFeedback?.blockReason) {
        return refused(`blockReason ${data.promptFeedback.blockReason}`);
      }
      const candidate = data.candidates?.[0];
      if (!candidate) return failed('sem candidates');
      if (candidate.finishReason !== 'STOP') {
        const blocked = ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION'];
        return blocked.includes(candidate.finishReason)
          ? refused(`finishReason ${candidate.finishReason}`)
          : failed(`finishReason ${candidate.finishReason}`);
      }
      // Partes de raciocínio (thought) não fazem parte da resposta.
      const text = (candidate.content?.parts ?? [])
        .filter((p: { thought?: boolean; text?: string }) => !p.thought && p.text)
        .map((p: { text: string }) => p.text)
        .join('');
      return text ? { ok: true, text } : failed('resposta vazia');
    },
  };
}

// ---------------------------------------------------------------------------
// Anthropic Claude
// ---------------------------------------------------------------------------

function claude(apiKey: string, model: string): Provider {
  // Uma nova tentativa (erros 429/5xx/rede): cabe no limite de tempo da função.
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });
  return {
    name: 'claude',
    label: 'Anthropic Claude',
    model,
    async call(request) {
      try {
        const response = await client.beta.messages.create({
          model,
          max_tokens: 16000,
          // Se o modelo recusar por engano, o servidor tenta o modelo reserva
          // recomendado, na mesma chamada.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: request.system,
          output_config: {
            effort: request.effort,
            format: { type: 'json_schema', schema: request.schema },
          },
          messages: [{ role: 'user', content: request.userContent }],
        });
        if (response.stop_reason === 'refusal') return refused('stop_reason refusal');
        const text = response.content.find((b) => b.type === 'text');
        if (response.stop_reason !== 'end_turn' || !text || text.type !== 'text') {
          return failed(`stop_reason ${response.stop_reason}`);
        }
        return { ok: true, text: text.text };
      } catch (error) {
        return failed(error instanceof Error ? error.message : String(error));
      }
    },
  };
}

// ---------------------------------------------------------------------------
// OpenAI (sem nível gratuito na API: exige cobrança ativa)
// ---------------------------------------------------------------------------

function openai(apiKey: string, model: string): Provider {
  return {
    name: 'openai',
    label: 'OpenAI',
    model,
    async call(request) {
      const res = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({
          model,
          instructions: request.system,
          input: request.userContent,
          reasoning: { effort: request.effort },
          text: {
            format: {
              type: 'json_schema',
              name: request.schemaName,
              schema: request.schema,
              strict: true,
            },
          },
          // Não guardar a conversa na OpenAI.
          store: false,
        }),
      });
      if (!res.ok) return failed(`HTTP ${res.status}: ${(await res.text()).slice(0, 500)}`);

      const data = await res.json();
      type Part = { type: string; text?: string; refusal?: string };
      const parts: Part[] = (data.output ?? [])
        .filter((item: { type: string }) => item.type === 'message')
        .flatMap((item: { content?: Part[] }) => item.content ?? []);
      const refusal = parts.find((p) => p.type === 'refusal');
      if (refusal) return refused(refusal.refusal ?? 'refusal');
      if (data.status !== 'completed') {
        const reason = data.incomplete_details?.reason;
        return reason === 'content_filter'
          ? refused('content_filter')
          : failed(`status ${data.status} ${reason ?? ''}`);
      }
      const text = parts
        .filter((p) => p.type === 'output_text')
        .map((p) => p.text ?? '')
        .join('');
      return text ? { ok: true, text } : failed('resposta vazia');
    },
  };
}

// ---------------------------------------------------------------------------

const DEFAULT_MODELS: Record<ProviderName, string> = {
  gemini: 'gemini-4-hydrogen',
  claude: 'claude-opus-5-5',
  openai: 'gpt-6.2-astra',
};

const KEY_VARS: Record<ProviderName, string> = {
  gemini: 'GEMINI_API_KEY',
  claude: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
};

/**
 * Provedor ativo, pelos segredos da função. null se AI_PROVIDER for
 * desconhecido ou a chave do provedor escolhido não estiver cadastrada.
 */
export function providerFromEnv(env: { get(name: string): string | undefined }): Provider | null {
  const name = (env.get('AI_PROVIDER') ?? 'gemini').trim().toLowerCase() as ProviderName;
  if (!(name in DEFAULT_MODELS)) return null;
  const apiKey = env.get(KEY_VARS[name]);
  if (!apiKey) return null;
  const model = env.get('AI_MODEL')?.trim() || DEFAULT_MODELS[name];
  if (name === 'gemini') return gemini(apiKey, model);
  if (name === 'claude') return claude(apiKey, model);
  return openai(apiKey, model);
}
