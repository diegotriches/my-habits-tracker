// supabase/functions/ai-assistant/providers.test.ts
// Rodado no CI com `deno test supabase/functions`. Nenhuma chamada sai para a
// rede: o fetch é substituído por respostas no formato de cada provedor.
import { assert, assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import { type AiCall, type AiOutcome, providerFromEnv } from './providers.ts';

const env = (vars: Record<string, string>) => ({ get: (name: string) => vars[name] });

const CALL: AiCall = {
  system: 'instruções',
  userContent: 'pedido',
  schema: { type: 'object', additionalProperties: false, required: [], properties: {} },
  schemaName: 'teste',
  effort: 'low',
};

interface Captured {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

/** Roda `fn` com o fetch respondendo `response`, e devolve o pedido feito. */
async function withFetch(
  response: { status?: number; body: unknown },
  fn: () => Promise<AiOutcome>
): Promise<{ outcome: AiOutcome; request: Captured }> {
  const original = globalThis.fetch;
  let request: Captured | null = null;
  globalThis.fetch = (input: string | URL | Request, init?: RequestInit) => {
    request = {
      url: String(input),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body ?? '{}')),
    };
    return Promise.resolve(
      new Response(JSON.stringify(response.body), { status: response.status ?? 200 })
    );
  };
  try {
    const outcome = await fn();
    assert(request, 'nenhum fetch feito');
    return { outcome, request };
  } finally {
    globalThis.fetch = original;
  }
}

// ---------------------------------------------------------------------------
// Escolha do provedor
// ---------------------------------------------------------------------------

Deno.test('sem AI_PROVIDER, usa o Gemini (com a chave dele)', () => {
  const provider = providerFromEnv(env({ GEMINI_API_KEY: 'k' }));
  assertEquals(provider?.name, 'gemini');
  assertEquals(provider?.label, 'Google Gemini');
  assertEquals(provider?.model, 'gemini-4-hydrogen');
});

Deno.test('AI_PROVIDER escolhe o provedor, e AI_MODEL troca o modelo', () => {
  assertEquals(providerFromEnv(env({ AI_PROVIDER: 'claude', ANTHROPIC_API_KEY: 'k' }))?.name, 'claude');
  assertEquals(providerFromEnv(env({ AI_PROVIDER: ' OpenAI ', OPENAI_API_KEY: 'k' }))?.name, 'openai');
  assertEquals(
    providerFromEnv(env({ GEMINI_API_KEY: 'k', AI_MODEL: 'gemini-3.5-flash-lite' }))?.model,
    'gemini-3.5-flash-lite'
  );
});

Deno.test('sem a chave do provedor escolhido, ou provedor desconhecido: null', () => {
  assertEquals(providerFromEnv(env({})), null);
  assertEquals(providerFromEnv(env({ AI_PROVIDER: 'openai', GEMINI_API_KEY: 'k' })), null);
  assertEquals(providerFromEnv(env({ AI_PROVIDER: 'outro', GEMINI_API_KEY: 'k' })), null);
});

// ---------------------------------------------------------------------------
// Gemini
// ---------------------------------------------------------------------------

const gemini = () => providerFromEnv(env({ GEMINI_API_KEY: 'chave-g' }))!;
const geminiReply = (candidate: unknown, extra: Record<string, unknown> = {}) => ({
  body: { candidates: [candidate], ...extra },
});

Deno.test('Gemini: monta o pedido com chave, instruções, schema e raciocínio', async () => {
  const { outcome, request } = await withFetch(
    geminiReply({ finishReason: 'STOP', content: { parts: [{ text: '{}' }] } }),
    () => gemini().call(CALL)
  );
  assert(outcome.ok);
  assertStringIncludes(request.url, '/models/gemini-4-hydrogen:generateContent');
  assertEquals(request.headers.get('x-goog-api-key'), 'chave-g');
  assertEquals(request.body.systemInstruction, { parts: [{ text: 'instruções' }] });
  const config = request.body.generationConfig as Record<string, unknown>;
  assertEquals(config.responseMimeType, 'application/json');
  assertEquals(config.responseJsonSchema, CALL.schema);
  assertEquals(config.thinkingConfig, { thinkingLevel: 'low' });
});

Deno.test('Gemini: junta o texto e ignora as partes de raciocínio', async () => {
  const { outcome } = await withFetch(
    geminiReply({
      finishReason: 'STOP',
      content: { parts: [{ text: 'pensando...', thought: true }, { text: '{"a":' }, { text: '1}' }] },
    }),
    () => gemini().call(CALL)
  );
  assertEquals(outcome, { ok: true, text: '{"a":1}' });
});

Deno.test('Gemini: bloqueio vira recusa; corte e erro HTTP viram falha', async () => {
  const blocked = await withFetch(
    { body: { promptFeedback: { blockReason: 'SAFETY' } } },
    () => gemini().call(CALL)
  );
  assertEquals(blocked.outcome.ok === false && blocked.outcome.reason, 'refused');

  const safety = await withFetch(geminiReply({ finishReason: 'SAFETY' }), () => gemini().call(CALL));
  assertEquals(safety.outcome.ok === false && safety.outcome.reason, 'refused');

  const cut = await withFetch(geminiReply({ finishReason: 'MAX_TOKENS' }), () => gemini().call(CALL));
  assertEquals(cut.outcome.ok === false && cut.outcome.reason, 'failed');

  const limited = await withFetch(
    { status: 429, body: { error: { status: 'RESOURCE_EXHAUSTED' } } },
    () => gemini().call(CALL)
  );
  assert(limited.outcome.ok === false && limited.outcome.reason === 'failed');
  assertStringIncludes(limited.outcome.detail, '429');
});

// ---------------------------------------------------------------------------
// OpenAI
// ---------------------------------------------------------------------------

const openai = () => providerFromEnv(env({ AI_PROVIDER: 'openai', OPENAI_API_KEY: 'chave-o' }))!;
const message = (...content: unknown[]) => ({ type: 'message', content });

Deno.test('OpenAI: monta o pedido strict, sem guardar a conversa', async () => {
  const { outcome, request } = await withFetch(
    { body: { status: 'completed', output: [message({ type: 'output_text', text: '{}' })] } },
    () => openai().call(CALL)
  );
  assertEquals(outcome, { ok: true, text: '{}' });
  assertEquals(request.url, 'https://api.openai.com/v1/responses');
  assertEquals(request.headers.get('authorization'), 'Bearer chave-o');
  assertEquals(request.body.instructions, 'instruções');
  assertEquals(request.body.store, false);
  assertEquals(request.body.reasoning, { effort: 'low' });
  assertEquals(request.body.text, {
    format: { type: 'json_schema', name: 'teste', schema: CALL.schema, strict: true },
  });
});

Deno.test('OpenAI: ignora itens que não são mensagem (ex.: raciocínio)', async () => {
  const { outcome } = await withFetch(
    {
      body: {
        status: 'completed',
        output: [{ type: 'reasoning', summary: [] }, message({ type: 'output_text', text: '{"b":2}' })],
      },
    },
    () => openai().call(CALL)
  );
  assertEquals(outcome, { ok: true, text: '{"b":2}' });
});

Deno.test('OpenAI: recusa e filtro de conteúdo viram recusa; corte vira falha', async () => {
  const refusal = await withFetch(
    { body: { status: 'completed', output: [message({ type: 'refusal', refusal: 'não' })] } },
    () => openai().call(CALL)
  );
  assertEquals(refusal.outcome.ok === false && refusal.outcome.reason, 'refused');

  const filtered = await withFetch(
    { body: { status: 'incomplete', incomplete_details: { reason: 'content_filter' }, output: [] } },
    () => openai().call(CALL)
  );
  assertEquals(filtered.outcome.ok === false && filtered.outcome.reason, 'refused');

  const cut = await withFetch(
    { body: { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [] } },
    () => openai().call(CALL)
  );
  assertEquals(cut.outcome.ok === false && cut.outcome.reason, 'failed');
});
