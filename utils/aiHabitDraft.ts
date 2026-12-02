// utils/aiHabitDraft.ts
//
// "Criar hábito por texto" — lógica pura, coberta por testes.
//
// A IA devolve um rascunho (formato em `supabase/functions/ai-assistant`);
// aqui ele vira valores do formulário de criação, sempre dentro das regras
// do formulário (limites de tamanho, unidades conhecidas, horários válidos).
// O usuário revisa tudo antes de salvar: nada é gravado direto.

import {
  MAX_NAME_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_REMINDERS,
  MIN_NAME_LENGTH,
} from '@/constants/HabitForm';

/** Tamanho máximo do texto que o usuário pode mandar. */
export const MAX_DRAFT_TEXT_LENGTH = 300;

export interface HabitFormDraft {
  name: string;
  description: string;
  type: 'positive' | 'negative';
  /** 'weekly' = dias específicos (frequencyDays). */
  frequencyType: 'daily' | 'weekly';
  frequencyDays: number[];
  /** "3x por semana" / "10x por mês" (frequência livre). */
  frequencyGoal: { value: number; period: 'week' | 'month' } | null;
  /** Meta numérica diária; o valor vai como texto, como no campo do formulário. */
  target: { value: string; unit: string } | null;
  /** Horários 'HH:MM', sem repetição, em ordem. */
  reminders: string[];
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const int = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Valor da meta como o campo do formulário espera ("2", "1.5"). */
function formatTargetValue(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/**
 * Converte o rascunho da IA em valores do formulário. null quando o texto não
 * descrevia um hábito (`understood: false`) ou faltou um nome utilizável.
 *
 * @param units unidades aceitas pelo formulário (a da IA precisa ser uma delas)
 */
export function normalizeHabitDraft(raw: unknown, units: string[]): HabitFormDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  if (d.understood === false) return null;

  const name = str(d.name).slice(0, MAX_NAME_LENGTH).trim();
  if (name.length < MIN_NAME_LENGTH) return null;

  const draft: HabitFormDraft = {
    name,
    description: str(d.description).slice(0, MAX_DESCRIPTION_LENGTH).trim(),
    type: d.type === 'negative' ? 'negative' : 'positive',
    frequencyType: 'daily',
    frequencyDays: [...ALL_DAYS],
    frequencyGoal: null,
    target: null,
    reminders: [],
  };

  // Frequência
  const schedule = (d.schedule ?? {}) as Record<string, unknown>;
  const times = int(schedule.times);
  if (schedule.kind === 'specific_days' && Array.isArray(schedule.days)) {
    const days = [...new Set(schedule.days.map(int))]
      .filter((n): n is number => n !== null && n >= 0 && n <= 6)
      .sort((a, b) => a - b);
    // Nenhum dia ou todos: é diário.
    if (days.length > 0 && days.length < 7) {
      draft.frequencyType = 'weekly';
      draft.frequencyDays = days;
    }
  } else if (schedule.kind === 'times_per_week' && times !== null && times > 0) {
    if (times < 7) draft.frequencyGoal = { value: clamp(times, 1, 6), period: 'week' };
  } else if (schedule.kind === 'times_per_month' && times !== null && times > 0) {
    draft.frequencyGoal = { value: clamp(times, 1, 31), period: 'month' };
  }

  // Meta numérica
  const target = d.target as Record<string, unknown> | null | undefined;
  if (target && typeof target === 'object') {
    const value = typeof target.value === 'number' ? target.value : NaN;
    const unit = units.find((u) => u.toLowerCase() === str(target.unit).toLowerCase());
    if (unit && Number.isFinite(value) && value > 0 && value <= 999999) {
      draft.target = { value: formatTargetValue(value), unit };
    }
  }

  // Lembretes
  if (Array.isArray(d.reminders)) {
    draft.reminders = [...new Set(d.reminders.map(str).filter((t) => TIME_RE.test(t)))]
      .sort()
      .slice(0, MAX_REMINDERS);
  }

  return draft;
}
