// utils/habitForm.ts
// Regras do formulário de hábito (criar e editar): validação, resumos e a
// conversão entre os campos da tela e as colunas de `habits`.
import type {
  FrequencyGoalPeriod,
  Habit,
  HabitFrequencyType,
  HabitInsert,
  HabitType,
} from '@/types/database';
import { MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH, MIN_NAME_LENGTH } from '@/constants/HabitForm';

export const ALL_WEEK_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const MAX_TARGET_VALUE = 999999;

/** Campos editáveis do formulário, como a tela os guarda. */
export interface HabitFormValues {
  name: string;
  description: string;
  type: HabitType;
  color: string;
  hasTarget: boolean;
  /** Texto digitado (o campo aceita vírgula/ponto enquanto se digita). */
  targetValue: string;
  targetUnit: string;
  frequencyType: HabitFrequencyType;
  frequencyDays: number[];
  hasFrequencyGoal: boolean;
  frequencyGoalValue: number;
  frequencyGoalPeriod: FrequencyGoalPeriod;
  frequencyGoalCustomDays: number;
}

/** Só a parte de frequência (o modal de frequência guarda e restaura isto). */
export type FrequencyValues = Pick<
  HabitFormValues,
  | 'frequencyType'
  | 'frequencyDays'
  | 'hasFrequencyGoal'
  | 'frequencyGoalValue'
  | 'frequencyGoalPeriod'
  | 'frequencyGoalCustomDays'
>;

/**
 * Colunas de `habits` que o formulário grava — as mesmas ao criar e ao editar
 * (o tipo e o ícone só são definidos na criação). Tipado pelo schema: se uma
 * coluna mudar no banco, o erro aparece aqui.
 */
export type HabitFormFields = Required<
  Pick<
    HabitInsert,
    | 'name'
    | 'description'
    | 'color'
    | 'has_target'
    | 'target_value'
    | 'target_unit'
    | 'frequency_type'
    | 'frequency_days'
    | 'frequency_goal_value'
    | 'frequency_goal_period'
    | 'frequency_goal_custom_days'
  >
>;

export const DEFAULT_FREQUENCY: FrequencyValues = {
  frequencyType: 'daily',
  frequencyDays: ALL_WEEK_DAYS,
  hasFrequencyGoal: false,
  frequencyGoalValue: 0,
  frequencyGoalPeriod: 'week',
  frequencyGoalCustomDays: 0,
};

/** Máximo de vezes que a meta de frequência aceita no período. */
export function maxGoalForPeriod(period: FrequencyGoalPeriod, customDays: number): number {
  switch (period) {
    case 'week':
      return 7;
    case 'month':
      return 31;
    case 'custom':
      return customDays || 9999;
    default:
      return 9999;
  }
}

/** Mensagem do primeiro erro do formulário, ou null se estiver válido. */
export function validateHabitForm(v: HabitFormValues): string | null {
  const trimmedName = v.name.trim();
  if (!trimmedName) return 'Digite um nome para o hábito';
  if (trimmedName.length < MIN_NAME_LENGTH)
    return `O nome deve ter pelo menos ${MIN_NAME_LENGTH} caracteres`;
  if (trimmedName.length > MAX_NAME_LENGTH)
    return `O nome deve ter no máximo ${MAX_NAME_LENGTH} caracteres`;
  if (v.description.trim().length > MAX_DESCRIPTION_LENGTH)
    return `A descrição deve ter no máximo ${MAX_DESCRIPTION_LENGTH} caracteres`;

  if (v.hasTarget) {
    const value = parseFloat(v.targetValue);
    if (!v.targetValue || isNaN(value)) return 'Digite um valor válido para a meta';
    if (value <= 0) return 'O valor da meta deve ser maior que zero';
    if (value > MAX_TARGET_VALUE) return 'O valor da meta é muito alto';
    if (!v.targetUnit.trim()) return 'Selecione uma unidade para a meta';
  }

  if (v.hasFrequencyGoal) {
    const max = maxGoalForPeriod(v.frequencyGoalPeriod, v.frequencyGoalCustomDays);
    if (v.frequencyGoalValue <= 0) return 'Digite quantas vezes para a meta de frequência';
    if (v.frequencyGoalValue > max) return `A meta não pode exceder ${max} vezes neste período`;
    if (v.frequencyGoalPeriod === 'custom' && v.frequencyGoalCustomDays <= 0)
      return 'Digite o número de dias para a meta personalizada';
  }

  if (!v.hasFrequencyGoal && v.frequencyType === 'weekly' && v.frequencyDays.length === 0)
    return 'Selecione pelo menos um dia da semana';

  return null;
}

/**
 * Colunas a gravar a partir do formulário (já validado). Campos desligados
 * vão como null, para a edição apagar o que havia antes.
 */
export function habitFieldsFromForm(v: HabitFormValues): HabitFormFields {
  const goal = v.hasFrequencyGoal;
  return {
    name: v.name.trim(),
    description: v.description.trim() || null,
    color: v.color,
    has_target: v.hasTarget,
    target_value: v.hasTarget ? parseFloat(v.targetValue) : null,
    target_unit: v.hasTarget ? v.targetUnit.trim() : null,
    frequency_type: v.frequencyType,
    frequency_days: v.frequencyType === 'weekly' ? v.frequencyDays : null,
    frequency_goal_value: goal ? v.frequencyGoalValue : null,
    frequency_goal_period: goal ? v.frequencyGoalPeriod : null,
    frequency_goal_custom_days:
      goal && v.frequencyGoalPeriod === 'custom' ? v.frequencyGoalCustomDays : null,
  };
}

/** Preenche o formulário de edição com um hábito salvo. */
export function formValuesFromHabit(h: Habit): HabitFormValues {
  const hasGoal = !!h.frequency_goal_value && h.frequency_goal_value > 0;
  return {
    name: h.name,
    description: h.description || '',
    type: h.type,
    color: h.color,
    hasTarget: h.has_target,
    targetValue: h.has_target ? h.target_value?.toString() || '' : '',
    targetUnit: h.has_target ? h.target_unit || '' : '',
    frequencyType: h.frequency_type || 'daily',
    frequencyDays: h.frequency_days || ALL_WEEK_DAYS,
    hasFrequencyGoal: hasGoal,
    frequencyGoalValue: hasGoal ? (h.frequency_goal_value ?? 0) : 0,
    frequencyGoalPeriod: hasGoal ? h.frequency_goal_period || 'week' : 'week',
    frequencyGoalCustomDays: hasGoal ? h.frequency_goal_custom_days || 0 : 0,
  };
}

const DAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Resumo da frequência na linha do formulário (ex.: "3x por semana"). */
export function frequencySummary(v: FrequencyValues): string {
  if (v.hasFrequencyGoal) {
    const periodLabel =
      v.frequencyGoalPeriod === 'week'
        ? 'semana'
        : v.frequencyGoalPeriod === 'month'
          ? 'mês'
          : `${v.frequencyGoalCustomDays || '?'} dias`;
    return v.frequencyGoalValue > 0
      ? `${v.frequencyGoalValue}x por ${periodLabel}`
      : 'Meta personalizada';
  }
  if (v.frequencyType === 'weekly') {
    const days = v.frequencyDays;
    if (days.length === 7) return 'Todos os dias';
    if (days.length === 0) return 'Nenhum dia';
    if (days.length <= 3) return days.map((d) => DAY_LABELS[d]).join(', ');
    return `${days.length} dias/semana`;
  }
  return 'Todos os dias';
}

/** Resumo da meta numérica na linha do formulário (ex.: "2 litros/dia"). */
export function targetSummary(
  v: Pick<HabitFormValues, 'hasTarget' | 'targetValue' | 'targetUnit'>
): string {
  if (!v.hasTarget) return 'Desativada';
  if (v.targetValue && v.targetUnit) return `${v.targetValue} ${v.targetUnit}/dia`;
  return 'Configurar...';
}
