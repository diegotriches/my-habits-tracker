// utils/aiInsights.ts
//
// Análise com IA (tela de estatísticas, e por hábito na tela de detalhes) —
// lógica pura, coberta por testes.
//
// A IA não recebe o histórico bruto: o app resume as últimas semanas de cada
// hábito em números já contados com as regras do app (meta semanal, meta
// numérica só conta ao atingir o valor, semana de domingo a sábado). Modelos
// de linguagem erram contagens longas; aqui eles só interpretam.
//
// Vai só o necessário: nome, tipo, frequência e números. Nada de e-mail,
// nome do usuário ou ids.

import { addDays, endOfWeek, format, isAfter, isBefore, startOfDay, startOfWeek } from 'date-fns';
import { Completion, Habit } from '@/types/database';
import { formatSelectedDays, getFrequencyGoal } from './habitHelpers';

/** Semanas analisadas (a atual, em andamento, entra como parcial). */
export const INSIGHTS_WEEKS = 8;
/** Limite de hábitos enviados, para o pedido não crescer sem controle. */
export const INSIGHTS_MAX_HABITS = 30;
/** Semanas da análise de um hábito só (cabe mais histórico num pedido menor). */
export const HABIT_INSIGHTS_WEEKS = 12;

type InsightsHabitSource = Pick<
  Habit,
  | 'name'
  | 'type'
  | 'created_at'
  | 'has_target'
  | 'target_value'
  | 'target_unit'
  | 'frequency_type'
  | 'frequency_days'
  | 'frequency_goal_value'
  | 'frequency_goal_period'
  | 'frequency_goal_custom_days'
> & { id: string };

type InsightsCompletionSource = Pick<Completion, 'habit_id' | 'completed_at' | 'value_achieved'>;

export interface InsightsWeek {
  /** Domingo que abre a semana (yyyy-MM-dd). */
  start: string;
  /** Dias com o hábito feito (meta numérica: dias em que o valor foi atingido). */
  daysDone: number;
  /** Dias exigidos na semana (diário: os dias da semana em que o hábito existia); null se a meta não é semanal. */
  target: number | null;
  /** Semana em andamento ou em que o hábito foi criado. */
  partial: boolean;
}

export interface InsightsHabit {
  name: string;
  type: 'positive' | 'negative';
  /** Frequência por extenso, como o app mostra. */
  frequency: string;
  numericGoal: { value: number; unit: string } | null;
  createdAt: string;
  weeks: InsightsWeek[];
  /** Dias feitos por dia da semana no período (domingo a sábado). */
  weekdayDone: number[];
  /** Meta numérica: dias com algum registro (atingindo ou não o valor). */
  numericDaysLogged: number | null;
  lastDone: string | null;
}

export interface InsightsPayload {
  today: string;
  weeks: number;
  habits: InsightsHabit[];
}

/** Análise de um hábito: o mesmo resumo, mais a sequência atual e a melhor. */
export interface HabitInsightsPayload {
  today: string;
  weeks: number;
  habit: InsightsHabit;
  /** Em dias feitos, como na tela de detalhes. */
  streak: { current: number; best: number };
}

/** Primeiro dia buscado no banco para a análise (domingo da semana mais antiga). */
export function insightsStartDate(now: Date, weeks: number = INSIGHTS_WEEKS): Date {
  return startOfWeek(addDays(now, -7 * (weeks - 1)), { weekStartsOn: 0 });
}

/** Frequência por extenso, no mesmo vocabulário das telas. */
export function describeFrequency(habit: InsightsHabitSource): string {
  const explicit =
    habit.frequency_goal_value && habit.frequency_goal_value > 0 && habit.frequency_goal_period;
  if (explicit) {
    const v = habit.frequency_goal_value;
    if (habit.frequency_goal_period === 'week') return `${v}x por semana`;
    if (habit.frequency_goal_period === 'month') return `${v}x por mês`;
    return `${v}x a cada ${habit.frequency_goal_custom_days ?? '?'} dias`;
  }
  const goal = getFrequencyGoal(habit);
  if (goal && habit.frequency_days) {
    return `${formatSelectedDays(habit.frequency_days).toLowerCase()} (${goal.value}x por semana, vale qualquer dia)`;
  }
  return 'todos os dias';
}

const dayKey = (date: Date) => format(date, 'yyyy-MM-dd');

/**
 * Resumo das últimas `weeks` semanas dos hábitos em uso, para a IA.
 *
 * @param habits      hábitos em uso (ativos e não arquivados), na ordem da home
 * @param completions conclusões desses hábitos desde `insightsStartDate(now)`
 */
export function buildInsightsPayload(
  habits: InsightsHabitSource[],
  completions: InsightsCompletionSource[],
  now: Date,
  weeks: number = INSIGHTS_WEEKS
): InsightsPayload {
  const today = startOfDay(now);
  const firstWeek = insightsStartDate(now, weeks);

  // Maior valor registrado por hábito e dia (dia local).
  const byHabit = new Map<string, Map<string, number>>();
  for (const c of completions) {
    const day = dayKey(new Date(c.completed_at));
    let days = byHabit.get(c.habit_id);
    if (!days) byHabit.set(c.habit_id, (days = new Map()));
    days.set(day, Math.max(days.get(day) ?? 0, c.value_achieved ?? 0));
  }

  const result: InsightsHabit[] = habits.slice(0, INSIGHTS_MAX_HABITS).map((habit) => {
    const created = startOfDay(new Date(habit.created_at));
    const numeric =
      habit.has_target && habit.target_value && habit.target_value > 0
        ? { value: habit.target_value, unit: habit.target_unit ?? '' }
        : null;
    const goal = getFrequencyGoal(habit);
    const weeklyTarget = goal && goal.period === 'week' ? Math.min(goal.value, 7) : null;

    const logged = byHabit.get(habit.id) ?? new Map<string, number>();
    const isDone = (value: number) => (numeric ? value >= numeric.value : true);
    const doneDays = [...logged.entries()]
      .filter(([, value]) => isDone(value))
      .map(([day]) => day)
      .sort();

    const weekdayDone = [0, 0, 0, 0, 0, 0, 0];
    const habitWeeks: InsightsWeek[] = [];

    for (let ws = firstWeek; !isAfter(ws, today); ws = addDays(ws, 7)) {
      const we = endOfWeek(ws, { weekStartsOn: 0 });
      if (isBefore(we, created)) continue; // semana inteira antes de o hábito existir

      // Dias da semana em que o hábito já existia, até hoje.
      let existingDays = 0;
      let daysDone = 0;
      for (let d = ws; !isAfter(d, we); d = addDays(d, 1)) {
        if (isBefore(d, created) || isAfter(d, today)) continue;
        existingDays++;
        const value = logged.get(dayKey(d));
        if (value !== undefined && isDone(value)) {
          daysDone++;
          weekdayDone[d.getDay()]++;
        }
      }

      const isDaily = goal === null;
      habitWeeks.push({
        start: dayKey(ws),
        daysDone,
        target: isDaily ? existingDays : weeklyTarget,
        partial: existingDays < 7,
      });
    }

    return {
      name: habit.name,
      type: habit.type,
      frequency: describeFrequency(habit),
      numericGoal: numeric,
      createdAt: dayKey(created),
      weeks: habitWeeks,
      weekdayDone,
      numericDaysLogged: numeric ? logged.size : null,
      lastDone: doneDays.length > 0 ? doneDays[doneDays.length - 1] : null,
    };
  });

  return { today: dayKey(today), weeks, habits: result };
}

/**
 * Resumo de um hábito para a análise da tela de detalhes.
 *
 * @param completions conclusões do hábito desde `insightsStartDate(now, HABIT_INSIGHTS_WEEKS)`
 */
export function buildHabitInsightsPayload(
  habit: InsightsHabitSource,
  completions: InsightsCompletionSource[],
  streak: { current: number; best: number },
  now: Date
): HabitInsightsPayload {
  const { today, weeks, habits } = buildInsightsPayload(
    [habit],
    completions.filter((c) => c.habit_id === habit.id),
    now,
    HABIT_INSIGHTS_WEEKS
  );
  return { today, weeks, habit: habits[0], streak };
}

// ---------------------------------------------------------------------------
// Resposta da IA
// ---------------------------------------------------------------------------

export type InsightKind = 'positive' | 'attention' | 'suggestion';

export interface Insight {
  kind: InsightKind;
  /** Hábito a que se refere (null = geral). */
  habit: string | null;
  title: string;
  detail: string;
}

export interface InsightsResult {
  summary: string;
  insights: Insight[];
}

const INSIGHT_KINDS: InsightKind[] = ['positive', 'attention', 'suggestion'];
export const MAX_INSIGHTS = 6;

const text = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

/**
 * Valida a resposta da função: descarta itens malformados em vez de falhar
 * tudo. null se não sobrar nada para mostrar.
 */
export function parseInsightsResult(raw: unknown): InsightsResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const summary = text(obj.summary, 600);
  const insights: Insight[] = [];
  if (Array.isArray(obj.insights)) {
    for (const item of obj.insights) {
      if (!item || typeof item !== 'object') continue;
      const i = item as Record<string, unknown>;
      const title = text(i.title, 120);
      const detail = text(i.detail, 600);
      if (!title || !detail || !INSIGHT_KINDS.includes(i.kind as InsightKind)) continue;
      insights.push({ kind: i.kind as InsightKind, habit: text(i.habit, 60), title, detail });
      if (insights.length === MAX_INSIGHTS) break;
    }
  }
  if (!summary && insights.length === 0) return null;
  return { summary: summary ?? '', insights };
}
