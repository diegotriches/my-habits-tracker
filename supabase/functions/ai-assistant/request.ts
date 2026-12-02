// supabase/functions/ai-assistant/request.ts
//
// Validação do pedido recebido pela função ai-assistant e montagem do que
// vai para a IA (instruções, texto e JSON schema). Sem rede nem banco, para
// ser testável (request.test.ts, rodado no CI com `deno test`).
//
// Os formatos de resposta precisam bater com o que o app valida:
// `parseInsightsResult` (utils/aiInsights.ts; vale para 'insights' e
// 'habit_insights') e `normalizeHabitDraft` (utils/aiHabitDraft.ts).

/** Pedidos por usuário e dia (fuso de São Paulo). Cada chave é um valor do enum `ai_feature`. */
export const DAILY_LIMITS = { insights: 5, habit_draft: 20, habit_insights: 10 } as const;
export type Feature = keyof typeof DAILY_LIMITS;

export const MAX_TEXT_LENGTH = 300;
export const MAX_PAYLOAD_CHARS = 60_000;
export const MAX_HABIT_PAYLOAD_CHARS = 20_000;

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

const HABIT_INSIGHTS_SYSTEM = `Você é o assistente de um app de rastreamento de hábitos. Recebe, em JSON, um resumo das últimas semanas de UM hábito do usuário, já contado pelo app, e escreve uma análise desse hábito. Escreva em português do Brasil, num tom encorajador e direto, sem julgar.

Como ler os dados:
- today: a data de hoje. habit.weeks: uma entrada por semana, de domingo a sábado. daysDone = dias feitos; target = dias exigidos na semana (null quando a meta não é semanal, ex.: "10x por mês"); partial = semana em andamento ou semana em que o hábito foi criado — não trate como falha.
- habit.type "negative": hábito a evitar. Marcar significa que o usuário conseguiu evitar, ou seja, é bom.
- habit.numericGoal: meta numérica por dia. Nesses hábitos daysDone conta só os dias em que o valor foi atingido, e numericDaysLogged conta os dias com algum registro.
- habit.weekdayDone: dias feitos por dia da semana no período, de domingo a sábado.
- streak.current e streak.best: sequência atual e a melhor, em dias feitos (nas metas semanais, soma os dias das semanas seguidas em que a meta foi batida).
- Hábito criado há poucos dias (habit.createdAt) ainda não tem histórico para conclusões firmes; diga isso.

Responda com:
- summary: uma ou duas frases sobre como o hábito está indo no período.
- insights: de 2 a 4 observações sobre este hábito, as mais úteis primeiro. kind "positive" para o que vai bem; "attention" para o que está caindo ou abaixo da meta; "suggestion" para um ajuste concreto (ex.: o dia da semana mais fraco, uma meta que não está sendo alcançada, a tendência das últimas semanas, como recuperar a sequência). habit = null. title curto, de até 8 palavras. detail com uma ou duas frases que citam os números que sustentam a observação.

Baseie-se só nos dados recebidos e não invente causas que eles não mostram. Não dê conselhos médicos.`;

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

export type Job = {
  feature: Feature;
  schemaName: string;
  system: string;
  userContent: string;
  schema: Record<string, unknown>;
  effort: 'low' | 'medium';
};

/** Monta o pedido à IA a partir do corpo recebido, ou null se for inválido. */
export function parseRequest(body: unknown): Job | null {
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
      schemaName: 'insights',
      system: INSIGHTS_SYSTEM,
      userContent: serialized,
      schema: INSIGHTS_SCHEMA,
      effort: 'medium',
    };
  }

  if (b.feature === 'habit_insights') {
    const payload = b.payload as Record<string, unknown> | undefined;
    const habit = payload?.habit as Record<string, unknown> | undefined;
    if (!payload || typeof payload !== 'object' || !habit || typeof habit !== 'object') return null;
    if (typeof habit.name !== 'string' || !Array.isArray(habit.weeks)) return null;
    const serialized = JSON.stringify(payload);
    if (serialized.length > MAX_HABIT_PAYLOAD_CHARS) return null;
    return {
      feature: 'habit_insights',
      schemaName: 'habit_insights',
      system: HABIT_INSIGHTS_SYSTEM,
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
      schemaName: 'habit_draft',
      system: DRAFT_SYSTEM,
      userContent: `Unidades permitidas: ${units.join(', ')}\n\nDescrição do hábito:\n${text}`,
      schema: draftSchema(units as string[]),
      effort: 'low',
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
