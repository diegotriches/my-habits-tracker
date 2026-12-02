import {
  countsAsDone,
  doneDaysThisWeek,
  nextWeeklyOccurrence,
  progressWindowDates,
  reminderSkipUntil,
  updateDoneDays,
  weekStartKey,
} from '../reminderSchedule';
import { NOW, local } from './testHelpers';

// NOW = quarta (3), 11/11/2026, 15h. Semana: domingo 08/11 a sábado 14/11.
const TOMORROW = local('2026-11-12', '00:00');
const NEXT_WEEK = local('2026-11-15', '00:00');
const fmt = (d: Date) =>
  `${d.toDateString()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;

describe('nextWeeklyOccurrence', () => {
  it('hoje, horário ainda por vir: toca hoje', () => {
    expect(fmt(nextWeeklyOccurrence(3, '21:30', NOW))).toBe(fmt(local('2026-11-11', '21:30')));
  });

  it('hoje, horário que já passou: próxima semana', () => {
    expect(fmt(nextWeeklyOccurrence(3, '08:00', NOW))).toBe(fmt(local('2026-11-18', '08:00')));
  });

  it('hábito já feito hoje: pula hoje e fica para a próxima semana', () => {
    expect(fmt(nextWeeklyOccurrence(3, '21:30', NOW, { skipUntil: TOMORROW }))).toBe(
      fmt(local('2026-11-18', '21:30'))
    );
  });

  it('outro dia da semana não é afetado pelo "feito hoje"', () => {
    // quinta (4), 12/11
    expect(fmt(nextWeeklyOccurrence(4, '08:00', NOW, { skipUntil: TOMORROW }))).toBe(
      fmt(local('2026-11-12', '08:00'))
    );
  });

  it('meta semanal batida: os dias que faltam da semana vão para a próxima', () => {
    // quinta (4) e sábado (6) desta semana → semana que vem
    expect(fmt(nextWeeklyOccurrence(4, '08:00', NOW, { skipUntil: NEXT_WEEK }))).toBe(
      fmt(local('2026-11-19', '08:00'))
    );
    expect(fmt(nextWeeklyOccurrence(6, '08:00', NOW, { skipUntil: NEXT_WEEK }))).toBe(
      fmt(local('2026-11-21', '08:00'))
    );
    // domingo (0) já é da semana que vem: não muda
    expect(fmt(nextWeeklyOccurrence(0, '08:00', NOW, { skipUntil: NEXT_WEEK }))).toBe(
      fmt(local('2026-11-15', '08:00'))
    );
  });

  it('antecedência mínima: horário perto demais vai para a próxima semana', () => {
    const almost = local('2026-11-11', '21:29');
    expect(fmt(nextWeeklyOccurrence(3, '21:30', almost, { minLeadMs: 2 * 60_000 }))).toBe(
      fmt(local('2026-11-18', '21:30'))
    );
  });

  it('aceita horário com segundos', () => {
    expect(fmt(nextWeeklyOccurrence(3, '21:30:00', NOW))).toBe(fmt(local('2026-11-11', '21:30')));
  });
});

describe('progressWindowDates', () => {
  const periods = [
    { period: 'morning' as const, time: '08:00' },
    { period: 'afternoon' as const, time: '15:00' },
    { period: 'evening' as const, time: '21:00' },
  ];

  it('pula os horários que já passaram hoje', () => {
    const dates = progressWindowDates(periods, NOW, null, 2).map((x) => fmt(x.date));
    expect(dates).toEqual([
      fmt(local('2026-11-11', '21:00')),
      fmt(local('2026-11-12', '08:00')),
      fmt(local('2026-11-12', '15:00')),
      fmt(local('2026-11-12', '21:00')),
    ]);
  });

  it('meta de hoje atingida: nada hoje, a partir de amanhã normal', () => {
    const dates = progressWindowDates(periods, NOW, TOMORROW, 2).map((x) => fmt(x.date));
    expect(dates[0]).toBe(fmt(local('2026-11-12', '08:00')));
    expect(dates).toHaveLength(3);
  });

  it('meta semanal batida: nada até o domingo', () => {
    const dates = progressWindowDates(periods, NOW, NEXT_WEEK, 7).map((x) => fmt(x.date));
    expect(dates[0]).toBe(fmt(local('2026-11-15', '08:00')));
    expect(dates).toHaveLength(9); // domingo, segunda e terça
  });

  it('a janela cobre os dias pedidos', () => {
    const dates = progressWindowDates([{ period: 'morning', time: '08:00' }], NOW, null, 7);
    expect(dates).toHaveLength(6); // hoje às 8h já passou
    expect(fmt(dates[5].date)).toBe(fmt(local('2026-11-17', '08:00')));
  });
});

describe('countsAsDone / doneDaysThisWeek', () => {
  const simple = { id: 'a', has_target: false, target_value: null };
  const target = { id: 'km', has_target: true, target_value: 5 };
  const c = (
    habit_id: string,
    day: string,
    value_achieved: number | null = null,
    time = '12:00'
  ) => ({
    habit_id,
    completed_at: local(day, time).toISOString(),
    value_achieved,
  });

  it('meta numérica só conta ao atingir o valor', () => {
    expect(countsAsDone(target, 3)).toBe(false);
    expect(countsAsDone(target, 5)).toBe(true);
    expect(countsAsDone(simple, null)).toBe(true);
  });

  it('dias desta semana (domingo a hoje), por hábito, pelo dia local', () => {
    const days = doneDaysThisWeek(
      [simple, target],
      [
        c('a', '2026-11-07'), // sábado da semana passada
        c('a', '2026-11-08'),
        c('a', '2026-11-10', null, '23:30'), // 02h30 UTC do dia 11
        c('a', '2026-11-10', null, '08:00'), // mesmo dia: conta uma vez
        c('km', '2026-11-09', 3), // abaixo da meta numérica
        c('km', '2026-11-11', 6),
        c('outro', '2026-11-11'),
      ],
      NOW
    );
    expect(Object.fromEntries(days)).toEqual({
      a: ['2026-11-08', '2026-11-10'],
      km: ['2026-11-11'],
    });
  });
});

describe('reminderSkipUntil', () => {
  it('sem nada feito: lembra normalmente', () => {
    expect(reminderSkipUntil(null, [], NOW)).toBeNull();
    expect(reminderSkipUntil(3, ['2026-11-09'], NOW)).toBeNull();
  });

  it('feito hoje: pula até amanhã', () => {
    expect(reminderSkipUntil(null, ['2026-11-11'], NOW)).toEqual(TOMORROW);
    expect(reminderSkipUntil(3, ['2026-11-09', '2026-11-11'], NOW)).toEqual(TOMORROW);
  });

  it('meta semanal batida (mesmo sem fazer hoje): pula até domingo', () => {
    expect(reminderSkipUntil(2, ['2026-11-09', '2026-11-10'], NOW)).toEqual(NEXT_WEEK);
    expect(reminderSkipUntil(2, ['2026-11-09', '2026-11-11'], NOW)).toEqual(NEXT_WEEK);
  });

  it('dias de outra semana não contam para a meta', () => {
    expect(reminderSkipUntil(2, ['2026-11-06', '2026-11-07', '2026-11-10'], NOW)).toBeNull();
  });

  it('diário com todos os dias feitos: só hoje é pulado', () => {
    const allWeek = ['2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11'];
    expect(reminderSkipUntil(null, allWeek, NOW)).toEqual(TOMORROW);
  });

  it('no sábado, a meta batida pula até o domingo seguinte', () => {
    const saturday = local('2026-11-14', '10:00');
    expect(reminderSkipUntil(1, ['2026-11-14'], saturday)).toEqual(local('2026-11-15', '00:00'));
  });
});

describe('updateDoneDays / weekStartKey', () => {
  it('semana começa no domingo', () => {
    expect(weekStartKey(NOW)).toBe('2026-11-08');
    expect(weekStartKey(local('2026-11-08', '00:30'))).toBe('2026-11-08');
    expect(weekStartKey(local('2026-11-07', '23:30'))).toBe('2026-11-01');
  });

  it('marcar acrescenta, desmarcar tira, sem repetir', () => {
    expect(updateDoneDays(['2026-11-09'], '2026-11-11', true, NOW)).toEqual([
      '2026-11-09',
      '2026-11-11',
    ]);
    expect(updateDoneDays(['2026-11-09', '2026-11-11'], '2026-11-11', true, NOW)).toHaveLength(2);
    expect(updateDoneDays(['2026-11-09', '2026-11-11'], '2026-11-09', false, NOW)).toEqual([
      '2026-11-11',
    ]);
  });

  it('dias de outras semanas saem da lista e não entram', () => {
    expect(updateDoneDays(['2026-11-06', '2026-11-09'], '2026-11-07', true, NOW)).toEqual([
      '2026-11-09',
    ]);
  });
});
