// supabase/functions/ai-assistant/request.test.ts
// Rodado no CI com `deno test supabase/functions` (fora do Jest do app).
import { assert, assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import {
  DAILY_LIMITS,
  MAX_HABIT_PAYLOAD_CHARS,
  MAX_PAYLOAD_CHARS,
  MAX_TEXT_LENGTH,
  parseRequest,
} from './request.ts';

const UNITS = ['litros', 'minutos', 'páginas'];
const habit = { name: 'Ler', weeks: [] };

Deno.test('insights: pedido válido vira o resumo em JSON, com esforço médio', () => {
  const job = parseRequest({ feature: 'insights', payload: { today: '2026-12-02', habits: [habit] } });
  assert(job);
  assertEquals(job.feature, 'insights');
  assertEquals(job.effort, 'medium');
  assertEquals(JSON.parse(job.userContent).habits, [habit]);
});

Deno.test('insights: sem hábitos, hábitos demais ou resumo grande demais são recusados', () => {
  assertEquals(parseRequest({ feature: 'insights', payload: { habits: [] } }), null);
  assertEquals(parseRequest({ feature: 'insights', payload: { habits: Array(31).fill(habit) } }), null);
  const big = { name: 'x'.repeat(MAX_PAYLOAD_CHARS), weeks: [] };
  assertEquals(parseRequest({ feature: 'insights', payload: { habits: [big] } }), null);
  assertEquals(parseRequest({ feature: 'insights' }), null);
});

Deno.test('habit_insights: um hábito, com o mesmo formato de resposta da análise geral', () => {
  const payload = { today: '2026-12-02', weeks: 12, habit, streak: { current: 3, best: 10 } };
  const job = parseRequest({ feature: 'habit_insights', payload });
  assert(job);
  assertEquals(job.feature, 'habit_insights');
  assertEquals(job.effort, 'medium');
  assertEquals(JSON.parse(job.userContent), payload);
  const insights = parseRequest({ feature: 'insights', payload: { habits: [habit] } });
  assertEquals(job.schema, insights?.schema);
  assert(DAILY_LIMITS.habit_insights > 0);
});

Deno.test('habit_insights: sem hábito, malformado ou grande demais é recusado', () => {
  assertEquals(parseRequest({ feature: 'habit_insights' }), null);
  assertEquals(parseRequest({ feature: 'habit_insights', payload: {} }), null);
  assertEquals(parseRequest({ feature: 'habit_insights', payload: { habit: { name: 'Ler' } } }), null);
  const big = { name: 'x'.repeat(MAX_HABIT_PAYLOAD_CHARS), weeks: [] };
  assertEquals(parseRequest({ feature: 'habit_insights', payload: { habit: big } }), null);
});

Deno.test('habit_draft: pedido válido leva o texto e as unidades permitidas', () => {
  const job = parseRequest({ feature: 'habit_draft', text: '  ler 10 páginas  ', units: UNITS });
  assert(job);
  assertEquals(job.effort, 'low');
  assertStringIncludes(job.userContent, 'ler 10 páginas');
  assertStringIncludes(job.userContent, 'litros, minutos, páginas');
  // A unidade da meta só pode ser uma das permitidas.
  const target = (job.schema.properties as Record<string, { anyOf: { properties?: { unit: { enum: string[] } } }[] }>).target;
  assertEquals(target.anyOf[1].properties?.unit.enum, UNITS);
});

Deno.test('habit_draft: texto vazio ou longo demais e unidades inválidas são recusados', () => {
  assertEquals(parseRequest({ feature: 'habit_draft', text: '   ', units: UNITS }), null);
  assertEquals(
    parseRequest({ feature: 'habit_draft', text: 'x'.repeat(MAX_TEXT_LENGTH + 1), units: UNITS }),
    null
  );
  assertEquals(parseRequest({ feature: 'habit_draft', text: 'ler', units: [] }), null);
  assertEquals(parseRequest({ feature: 'habit_draft', text: 'ler', units: [1, 2] }), null);
  assertEquals(parseRequest({ feature: 'habit_draft', text: 'ler', units: ['x'.repeat(21)] }), null);
});

Deno.test('pedido sem feature conhecida é recusado', () => {
  assertEquals(parseRequest(null), null);
  assertEquals(parseRequest('texto'), null);
  assertEquals(parseRequest({ feature: 'chat', text: 'oi' }), null);
});

// O modo strict da OpenAI exige, em todo objeto do schema,
// additionalProperties: false e todas as propriedades em required.
function assertStrictSchema(schema: unknown, path = 'schema'): void {
  if (!schema || typeof schema !== 'object') return;
  const node = schema as Record<string, unknown>;
  if (node.type === 'object') {
    assertEquals(node.additionalProperties, false, `${path}: additionalProperties`);
    const keys = Object.keys((node.properties ?? {}) as object).sort();
    assertEquals([...((node.required ?? []) as string[])].sort(), keys, `${path}: required`);
  }
  for (const [key, value] of Object.entries(node)) {
    if (Array.isArray(value)) value.forEach((v, i) => assertStrictSchema(v, `${path}.${key}[${i}]`));
    else if (value && typeof value === 'object') assertStrictSchema(value, `${path}.${key}`);
  }
}

Deno.test('os schemas valem para o modo strict (exigência da OpenAI)', () => {
  const insights = parseRequest({ feature: 'insights', payload: { habits: [habit] } });
  const draft = parseRequest({ feature: 'habit_draft', text: 'ler', units: UNITS });
  const habitInsights = parseRequest({ feature: 'habit_insights', payload: { habit } });
  assert(insights && draft && habitInsights);
  assertStrictSchema(insights.schema);
  assertStrictSchema(draft.schema);
  assertStrictSchema(habitInsights.schema);
});
