import {
  buildHabitInsightsPayload,
  buildInsightsPayload,
  HABIT_INSIGHTS_WEEKS,
  describeFrequency,
  insightsStartDate,
  MAX_INSIGHTS,
  parseInsightsResult,
} from '../aiInsights';
import { NOW, local, makeHabit } from './testHelpers';

// NOW = quarta, 11/11/2026. makeHabit cria em quinta, 01/10/2026.
// 8 semanas: de domingo 20/09 até a semana atual (08/11 a 14/11).
const done = (habitId: string, day: string, value: number | null = null, time = '12:00') => ({
  habit_id: habitId,
  completed_at: local(day, time).toISOString(),
  value_achieved: value,
});

describe('insightsStartDate', () => {
  it('é o domingo da semana mais antiga', () => {
    expect(insightsStartDate(NOW)).toEqual(local('2026-09-20', '00:00'));
  });
});

describe('describeFrequency', () => {
  it('descreve as frequências como as telas', () => {
    expect(describeFrequency(makeHabit())).toBe('todos os dias');
    expect(describeFrequency(makeHabit({ frequency_type: 'weekly', frequency_days: [3, 1] }))).toBe(
      'seg, qua (2x por semana, vale qualquer dia)'
    );
    expect(
      describeFrequency(makeHabit({ frequency_goal_value: 3, frequency_goal_period: 'week' }))
    ).toBe('3x por semana');
    expect(
      describeFrequency(makeHabit({ frequency_goal_value: 10, frequency_goal_period: 'month' }))
    ).toBe('10x por mês');
  });
});

describe('buildInsightsPayload', () => {
  it('hábito diário: semanas desde a criação, com a primeira e a atual parciais', () => {
    const { today, habits } = buildInsightsPayload([makeHabit()], [], NOW);
    expect(today).toBe('2026-11-11');
    const weeks = habits[0].weeks;
    expect(weeks).toHaveLength(7); // 27/09 até 08/11 (a de 20/09 é antes da criação)
    expect(weeks[0]).toEqual({ start: '2026-09-27', daysDone: 0, target: 3, partial: true });
    expect(weeks[1]).toEqual({ start: '2026-10-04', daysDone: 0, target: 7, partial: false });
    expect(weeks[6]).toEqual({ start: '2026-11-08', daysDone: 0, target: 4, partial: true });
  });

  it('conta dias (não conclusões), por dia da semana, e o último dia feito', () => {
    const completions = [
      done('habit-1', '2026-11-02', null, '08:00'), // segunda
      done('habit-1', '2026-11-02', null, '20:00'), // mesmo dia: conta uma vez
      done('habit-1', '2026-11-04'), // quarta
      done('habit-1', '2026-11-09'), // segunda
    ];
    const [habit] = buildInsightsPayload([makeHabit()], completions, NOW).habits;
    expect(habit.weeks[5]).toMatchObject({ start: '2026-11-01', daysDone: 2 });
    expect(habit.weeks[6]).toMatchObject({ start: '2026-11-08', daysDone: 1 });
    expect(habit.weekdayDone).toEqual([0, 2, 0, 1, 0, 0, 0]);
    expect(habit.lastDone).toBe('2026-11-09');
    expect(habit.numericDaysLogged).toBeNull();
  });

  it('usa o dia local: 23h de domingo não vira segunda', () => {
    const [habit] = buildInsightsPayload(
      [makeHabit()],
      [done('habit-1', '2026-11-08', null, '23:30')],
      NOW
    ).habits;
    expect(habit.weekdayDone[0]).toBe(1);
  });

  it('meta numérica: só conta o dia que atingiu o valor', () => {
    const habit = makeHabit({ has_target: true, target_value: 2, target_unit: 'litros' });
    const completions = [done('habit-1', '2026-11-09', 1.5), done('habit-1', '2026-11-10', 2)];
    const [result] = buildInsightsPayload([habit], completions, NOW).habits;
    expect(result.numericGoal).toEqual({ value: 2, unit: 'litros' });
    expect(result.weeks[6].daysDone).toBe(1);
    expect(result.numericDaysLogged).toBe(2);
    expect(result.lastDone).toBe('2026-11-10');
  });

  it('meta semanal (inclusive dias específicos) vira o alvo de cada semana', () => {
    const days = makeHabit({ id: 'd', frequency_type: 'weekly', frequency_days: [1, 3] });
    const monthly = makeHabit({
      id: 'm',
      frequency_goal_value: 10,
      frequency_goal_period: 'month',
    });
    const [a, b] = buildInsightsPayload([days, monthly], [], NOW).habits;
    expect(a.weeks[1].target).toBe(2);
    expect(b.weeks[1].target).toBeNull();
  });

  it('não envia ids, e respeita o limite de hábitos', () => {
    const habits = Array.from({ length: 35 }, (_, i) => makeHabit({ id: `id-secreto-${i}` }));
    const payload = buildInsightsPayload(habits, [], NOW);
    expect(payload.habits).toHaveLength(30);
    expect(JSON.stringify(payload)).not.toContain('id-secreto');
  });
});

describe('buildHabitInsightsPayload', () => {
  it('um hábito, 12 semanas, com a sequência, sem ids e só as conclusões dele', () => {
    const habit = makeHabit({ id: 'h1', name: 'Ler', created_at: '2026-06-01T12:00:00Z' });
    const payload = buildHabitInsightsPayload(
      habit,
      [done('h1', '2026-11-10'), done('h1', '2026-11-11'), done('outro', '2026-11-09')],
      { current: 2, best: 9 },
      NOW
    );
    expect(payload.weeks).toBe(HABIT_INSIGHTS_WEEKS);
    expect(payload.today).toBe('2026-11-11');
    expect(payload.streak).toEqual({ current: 2, best: 9 });
    expect(payload.habit.name).toBe('Ler');
    expect(payload.habit.weeks).toHaveLength(12);
    expect(payload.habit.weeks[0].start).toBe('2026-08-23');
    expect(payload.habit.weeks.at(-1)).toMatchObject({ start: '2026-11-08', daysDone: 2 });
    expect(payload.habit.lastDone).toBe('2026-11-11');
    expect(JSON.stringify(payload)).not.toContain('h1');
  });
});

describe('parseInsightsResult', () => {
  const item = (overrides = {}) => ({
    kind: 'positive',
    habit: 'Ler',
    title: 'Boa semana',
    detail: 'Leu 6 de 7 dias.',
    ...overrides,
  });

  it('aceita a resposta e apara os textos', () => {
    expect(parseInsightsResult({ summary: '  Tudo bem. ', insights: [item()] })).toEqual({
      summary: 'Tudo bem.',
      insights: [item()],
    });
  });

  it('descarta itens malformados e limita a quantidade', () => {
    const result = parseInsightsResult({
      summary: 'Resumo',
      insights: [
        item({ kind: 'outro' }),
        item({ title: '' }),
        null,
        item({ habit: null }),
        ...Array.from({ length: 10 }, () => item()),
      ],
    });
    expect(result!.insights).toHaveLength(MAX_INSIGHTS);
    expect(result!.insights[0].habit).toBeNull();
  });

  it('null quando não há nada para mostrar', () => {
    expect(parseInsightsResult(null)).toBeNull();
    expect(parseInsightsResult('texto')).toBeNull();
    expect(parseInsightsResult({ summary: ' ', insights: [] })).toBeNull();
  });
});
