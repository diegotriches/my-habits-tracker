import {
  DEFAULT_FREQUENCY,
  HabitFormValues,
  formValuesFromHabit,
  frequencySummary,
  habitFieldsFromForm,
  maxGoalForPeriod,
  targetSummary,
  validateHabitForm,
} from '../habitForm';
import { makeHabit } from './testHelpers';

const form = (overrides: Partial<HabitFormValues> = {}): HabitFormValues => ({
  name: 'Beber água',
  description: '',
  type: 'positive',
  color: '#10B981',
  hasTarget: false,
  targetValue: '',
  targetUnit: '',
  ...DEFAULT_FREQUENCY,
  ...overrides,
});

describe('validateHabitForm', () => {
  it('formulário preenchido: válido', () => {
    expect(validateHabitForm(form())).toBeNull();
  });

  it('nome vazio, curto ou longo demais', () => {
    expect(validateHabitForm(form({ name: '   ' }))).toBe('Digite um nome para o hábito');
    expect(validateHabitForm(form({ name: ' ab ' }))).toMatch(/pelo menos 3/);
    expect(validateHabitForm(form({ name: 'x'.repeat(51) }))).toMatch(/no máximo 50/);
    expect(validateHabitForm(form({ description: 'y'.repeat(201) }))).toMatch(/no máximo 200/);
  });

  it('meta numérica: valor e unidade obrigatórios, entre 0 e 999999', () => {
    const target = (targetValue: string, targetUnit = 'litros') =>
      validateHabitForm(form({ hasTarget: true, targetValue, targetUnit }));
    expect(target('')).toBe('Digite um valor válido para a meta');
    expect(target('abc')).toBe('Digite um valor válido para a meta');
    expect(target('0')).toBe('O valor da meta deve ser maior que zero');
    expect(target('1000000')).toBe('O valor da meta é muito alto');
    expect(target('2', ' ')).toBe('Selecione uma unidade para a meta');
    expect(target('2.5')).toBeNull();
  });

  it('meta de frequência: dentro do máximo do período', () => {
    const goal = (overrides: Partial<HabitFormValues>) =>
      validateHabitForm(form({ hasFrequencyGoal: true, frequencyGoalValue: 3, ...overrides }));
    expect(goal({ frequencyGoalValue: 0 })).toMatch(/quantas vezes/);
    expect(goal({ frequencyGoalValue: 8 })).toBe('A meta não pode exceder 7 vezes neste período');
    expect(goal({ frequencyGoalPeriod: 'month', frequencyGoalValue: 20 })).toBeNull();
    expect(goal({ frequencyGoalPeriod: 'custom', frequencyGoalCustomDays: 0 })).toMatch(
      /número de dias/
    );
    expect(goal({ frequencyGoalPeriod: 'custom', frequencyGoalCustomDays: 2 })).toMatch(
      /exceder 2 vezes/
    );
  });

  it('dias específicos: pelo menos um dia', () => {
    expect(validateHabitForm(form({ frequencyType: 'weekly', frequencyDays: [] }))).toBe(
      'Selecione pelo menos um dia da semana'
    );
    expect(validateHabitForm(form({ frequencyType: 'weekly', frequencyDays: [1, 3] }))).toBeNull();
  });
});

describe('maxGoalForPeriod', () => {
  it('semana 7, mês 31, personalizado = número de dias', () => {
    expect(maxGoalForPeriod('week', 0)).toBe(7);
    expect(maxGoalForPeriod('month', 0)).toBe(31);
    expect(maxGoalForPeriod('custom', 10)).toBe(10);
    expect(maxGoalForPeriod('custom', 0)).toBe(9999);
  });
});

describe('habitFieldsFromForm', () => {
  it('hábito diário simples: textos aparados e campos desligados como null', () => {
    expect(habitFieldsFromForm(form({ name: '  Ler  ', description: '  ' }))).toEqual({
      name: 'Ler',
      description: null,
      color: '#10B981',
      has_target: false,
      target_value: null,
      target_unit: null,
      frequency_type: 'daily',
      frequency_days: null,
      frequency_goal_value: null,
      frequency_goal_period: null,
      frequency_goal_custom_days: null,
    });
  });

  it('meta numérica e dias específicos', () => {
    const fields = habitFieldsFromForm(
      form({
        hasTarget: true,
        targetValue: '2.5',
        targetUnit: ' litros ',
        frequencyType: 'weekly',
        frequencyDays: [1, 3],
      })
    );
    expect(fields).toMatchObject({
      has_target: true,
      target_value: 2.5,
      target_unit: 'litros',
      frequency_type: 'weekly',
      frequency_days: [1, 3],
    });
  });

  it('valores digitados com a meta desligada não são gravados', () => {
    const fields = habitFieldsFromForm(
      form({ targetValue: '5', targetUnit: 'ml', frequencyGoalValue: 3 })
    );
    expect(fields).toMatchObject({
      target_value: null,
      target_unit: null,
      frequency_goal_value: null,
      frequency_goal_period: null,
    });
  });

  it('meta de frequência: dias personalizados só no período personalizado', () => {
    const goal = (period: 'week' | 'custom') =>
      habitFieldsFromForm(
        form({
          hasFrequencyGoal: true,
          frequencyGoalValue: 3,
          frequencyGoalPeriod: period,
          frequencyGoalCustomDays: 10,
        })
      );
    expect(goal('week')).toMatchObject({
      frequency_goal_value: 3,
      frequency_goal_period: 'week',
      frequency_goal_custom_days: null,
    });
    expect(goal('custom').frequency_goal_custom_days).toBe(10);
  });
});

describe('formValuesFromHabit', () => {
  it('hábito com meta e frequência: volta para o formulário', () => {
    const values = formValuesFromHabit(
      makeHabit({
        name: 'Beber água',
        description: null,
        has_target: true,
        target_value: 2,
        target_unit: 'litros',
        frequency_goal_value: 3,
        frequency_goal_period: 'week',
      })
    );
    expect(values).toMatchObject({
      description: '',
      hasTarget: true,
      targetValue: '2',
      targetUnit: 'litros',
      hasFrequencyGoal: true,
      frequencyGoalValue: 3,
      frequencyGoalPeriod: 'week',
    });
  });

  it('salvar sem mexer grava o mesmo hábito', () => {
    const habit = makeHabit({
      frequency_type: 'weekly',
      frequency_days: [1, 3],
      has_target: true,
      target_value: 30,
      target_unit: 'minutos',
    });
    expect(habitFieldsFromForm(formValuesFromHabit(habit))).toMatchObject({
      name: habit.name,
      frequency_type: 'weekly',
      frequency_days: [1, 3],
      target_value: 30,
      target_unit: 'minutos',
    });
  });

  it('meta antiga desligada (valor ou unidade sobrando no banco) não aparece', () => {
    const values = formValuesFromHabit(
      makeHabit({ has_target: false, target_value: 5, target_unit: 'ml', frequency_days: null })
    );
    expect(values).toMatchObject({
      targetValue: '',
      targetUnit: '',
      frequencyDays: [0, 1, 2, 3, 4, 5, 6],
    });
  });
});

describe('resumos', () => {
  it('frequência', () => {
    expect(frequencySummary(DEFAULT_FREQUENCY)).toBe('Todos os dias');
    const weekly = (frequencyDays: number[]) =>
      frequencySummary({ ...DEFAULT_FREQUENCY, frequencyType: 'weekly', frequencyDays });
    expect(weekly([1, 3])).toBe('Seg, Qua');
    expect(weekly([1, 2, 3, 4])).toBe('4 dias/semana');
    expect(weekly([])).toBe('Nenhum dia');
    const goal = { ...DEFAULT_FREQUENCY, hasFrequencyGoal: true, frequencyGoalValue: 3 };
    expect(frequencySummary(goal)).toBe('3x por semana');
    expect(frequencySummary({ ...goal, frequencyGoalPeriod: 'month' })).toBe('3x por mês');
    expect(
      frequencySummary({ ...goal, frequencyGoalPeriod: 'custom', frequencyGoalCustomDays: 10 })
    ).toBe('3x por 10 dias');
  });

  it('meta numérica', () => {
    expect(targetSummary({ hasTarget: false, targetValue: '', targetUnit: '' })).toBe('Desativada');
    expect(targetSummary({ hasTarget: true, targetValue: '', targetUnit: '' })).toBe(
      'Configurar...'
    );
    expect(targetSummary({ hasTarget: true, targetValue: '2', targetUnit: 'litros' })).toBe(
      '2 litros/dia'
    );
  });
});
