import { normalizeHabitDraft } from '../aiHabitDraft';

const UNITS = ['litros', 'ml', 'minutos', 'páginas'];

const raw = (overrides: Record<string, unknown> = {}) => ({
  understood: true,
  name: 'Beber água',
  description: null,
  type: 'positive',
  schedule: { kind: 'daily', days: [], times: null },
  target: null,
  reminders: [],
  ...overrides,
});

describe('normalizeHabitDraft', () => {
  it('hábito diário simples', () => {
    expect(normalizeHabitDraft(raw(), UNITS)).toEqual({
      name: 'Beber água',
      description: '',
      type: 'positive',
      frequencyType: 'daily',
      frequencyDays: [0, 1, 2, 3, 4, 5, 6],
      frequencyGoal: null,
      target: null,
      reminders: [],
    });
  });

  it('texto que não é hábito, ou sem nome utilizável: null', () => {
    expect(normalizeHabitDraft(raw({ understood: false }), UNITS)).toBeNull();
    expect(normalizeHabitDraft(raw({ name: ' a ' }), UNITS)).toBeNull();
    expect(normalizeHabitDraft(null, UNITS)).toBeNull();
  });

  it('corta nome e descrição nos limites do formulário', () => {
    const draft = normalizeHabitDraft(
      raw({ name: 'x'.repeat(80), description: 'y'.repeat(300) }),
      UNITS
    );
    expect(draft!.name).toHaveLength(50);
    expect(draft!.description).toHaveLength(200);
  });

  it('dias específicos: válidos, sem repetição, em ordem; nenhum ou todos viram diário', () => {
    const days = (d: unknown[]) =>
      normalizeHabitDraft(
        raw({ schedule: { kind: 'specific_days', days: d, times: null } }),
        UNITS
      );
    expect(days([5, 1, 1, 9, -1])).toMatchObject({
      frequencyType: 'weekly',
      frequencyDays: [1, 5],
    });
    expect(days([])).toMatchObject({ frequencyType: 'daily' });
    expect(days([0, 1, 2, 3, 4, 5, 6])).toMatchObject({ frequencyType: 'daily' });
  });

  it('vezes por semana ou por mês viram meta de frequência', () => {
    const times = (kind: string, n: number) =>
      normalizeHabitDraft(raw({ schedule: { kind, days: [], times: n } }), UNITS)!.frequencyGoal;
    expect(times('times_per_week', 3)).toEqual({ value: 3, period: 'week' });
    expect(times('times_per_week', 7)).toBeNull(); // 7x por semana = todo dia
    expect(times('times_per_week', 0)).toBeNull();
    expect(times('times_per_month', 40)).toEqual({ value: 31, period: 'month' });
  });

  it('meta numérica só com unidade conhecida e valor válido', () => {
    const target = (t: unknown) => normalizeHabitDraft(raw({ target: t }), UNITS)!.target;
    expect(target({ value: 2, unit: 'Litros' })).toEqual({ value: '2', unit: 'litros' });
    expect(target({ value: 1.555, unit: 'litros' })).toEqual({ value: '1.56', unit: 'litros' });
    expect(target({ value: 2, unit: 'galões' })).toBeNull();
    expect(target({ value: 0, unit: 'litros' })).toBeNull();
  });

  it('lembretes: só HH:MM válidos, sem repetição, em ordem, até o máximo', () => {
    const draft = normalizeHabitDraft(
      raw({
        reminders: ['21:00', '9:00', '09:00', '25:00', '07:30', '09:00', '12:00', '13:00', '14:00'],
      }),
      UNITS
    );
    expect(draft!.reminders).toEqual(['07:30', '09:00', '12:00', '13:00', '14:00']);
  });

  it('hábito negativo', () => {
    expect(normalizeHabitDraft(raw({ name: 'Não fumar', type: 'negative' }), UNITS)!.type).toBe(
      'negative'
    );
  });
});
