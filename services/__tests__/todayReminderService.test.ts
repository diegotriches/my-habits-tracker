import AsyncStorage from '@react-native-async-storage/async-storage';
import { todayReminderService, type ReminderPlan } from '../todayReminderService';
import { NOW, local } from '../../utils/__tests__/testHelpers';
import { flushPromises } from './fakeSupabase';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
// Getters: as fábricas sobem para o topo do arquivo, antes das constantes.
jest.mock('../exactAlarmService', () => ({
  exactAlarmService: {
    scheduleWeeklyReminders: (...args: unknown[]) => mockSchedule(...args),
  },
}));
jest.mock('../progressNotificationScheduler', () => ({
  progressNotificationScheduler: {
    scheduleWindow: (...args: unknown[]) => mockScheduleWindow(...args),
  },
}));

const mockSchedule = jest.fn((..._args: unknown[]) => Promise.resolve([] as string[]));
const mockScheduleWindow = jest.fn((..._args: unknown[]) => Promise.resolve(0));

// NOW = quarta, 11/11/2026. Semana: domingo 08/11 a sábado 14/11.
const NEXT_WEEK = local('2026-11-15', '00:00');
const TOMORROW = local('2026-11-12', '00:00');
const PROGRESS = {
  enabled: true,
  morning_enabled: true,
  morning_time: '08:00',
  afternoon_enabled: false,
  afternoon_time: '15:00',
  evening_enabled: false,
  evening_time: '21:00',
};

/** "Ler", 2x por semana, feito na segunda; "Água", diário com meta de 2 litros. */
const plan = (overrides: Partial<ReminderPlan> = {}): ReminderPlan => ({
  userId: 'user-1',
  weekStart: '2026-11-08',
  habits: [
    {
      id: 'ler',
      name: 'Ler',
      has_target: false,
      target_value: null,
      progress: PROGRESS,
      weeklyTarget: 2,
      doneDays: ['2026-11-09'],
    },
    {
      id: 'agua',
      name: 'Água',
      has_target: true,
      target_value: 2,
      progress: null,
      weeklyTarget: null,
      doneDays: [],
    },
  ],
  reminders: [
    { id: 'r1', habitId: 'ler', time: '20:00', days: [1, 3, 5], sound: 'default' },
    { id: 'r2', habitId: 'agua', time: '10:00', days: [0, 1, 2, 3, 4, 5, 6], sound: 'bell' },
  ],
  ...overrides,
});

const op = (
  habitId: string,
  day: string,
  kind: 'complete' | 'uncomplete' = 'complete',
  value: number | null = null
) => ({
  userId: 'user-1',
  habitId,
  day,
  kind,
  value,
});

const savedPlan = async () =>
  JSON.parse((await AsyncStorage.getItem('reminder_plan_v2')) ?? 'null') as ReminderPlan;

/** skipUntil passado ao reagendar os alarmes de um lembrete (último agendamento). */
const lastSkipUntil = (reminderId: string) => {
  const call = [...mockSchedule.mock.calls].reverse().find((c) => c[4] === reminderId);
  return (call?.[5] as { skipUntil: Date | null } | undefined)?.skipUntil;
};

beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'setImmediate', 'nextTick', 'queueMicrotask'] });
  jest.setSystemTime(NOW);
  await AsyncStorage.clear();
  mockSchedule.mockClear();
  mockScheduleWindow.mockClear();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('meta semanal', () => {
  it('bater a meta pula todos os lembretes do resto da semana', async () => {
    await todayReminderService.savePlan(plan());
    await todayReminderService.onOpEnqueued(op('ler', '2026-11-10')); // terça: 2 de 2

    expect(lastSkipUntil('r1')).toEqual(NEXT_WEEK);
    // Reagenda todos os dias do lembrete (não só o de hoje).
    expect(mockSchedule.mock.calls.at(-1)?.[3]).toEqual([1, 3, 5]);
    // Notificações de progresso também ficam para a semana que vem.
    expect(mockScheduleWindow.mock.calls.at(-1)?.[2]).toEqual(NEXT_WEEK);
    expect((await savedPlan()).habits[0].doneDays).toEqual(['2026-11-09', '2026-11-10']);
  });

  it('desmarcar um dia que deixa a meta abaixo devolve os lembretes', async () => {
    await todayReminderService.savePlan(plan());
    await todayReminderService.onOpEnqueued(op('ler', '2026-11-10'));
    await todayReminderService.onOpEnqueued(op('ler', '2026-11-09', 'uncomplete'));

    expect(lastSkipUntil('r1')).toBeNull();
    expect((await savedPlan()).habits[0].doneDays).toEqual(['2026-11-10']);
  });

  it('marcar hoje sem bater a meta pula só hoje', async () => {
    await todayReminderService.savePlan(plan({ habits: [{ ...plan().habits[0], doneDays: [] }] }));
    await todayReminderService.onOpEnqueued(op('ler', '2026-11-11'));
    expect(lastSkipUntil('r1')).toEqual(TOMORROW);
  });

  it('marcação de outra semana é ignorada', async () => {
    await todayReminderService.savePlan(plan());
    await todayReminderService.onOpEnqueued(op('ler', '2026-11-06'));
    expect(mockSchedule).not.toHaveBeenCalled();
    expect((await savedPlan()).habits[0].doneDays).toEqual(['2026-11-09']);
  });

  it('plano da semana passada: os dias feitos recomeçam do zero', async () => {
    const old = plan({ weekStart: '2026-11-01' });
    old.habits[0].doneDays = ['2026-11-05', '2026-11-06'];
    await todayReminderService.savePlan(old);
    await todayReminderService.onOpEnqueued(op('ler', '2026-11-10'));

    expect(lastSkipUntil('r1')).toBeNull(); // 1 de 2 nesta semana
    const saved = await savedPlan();
    expect(saved.weekStart).toBe('2026-11-08');
    expect(saved.habits[0].doneDays).toEqual(['2026-11-10']);
  });
});

describe('feito hoje e meta numérica', () => {
  it('meta numérica abaixo do valor não conta como feito', async () => {
    await todayReminderService.savePlan(plan());
    await todayReminderService.onOpEnqueued(op('agua', '2026-11-11', 'complete', 1));
    expect(lastSkipUntil('r2')).toBeNull();

    await todayReminderService.onOpEnqueued(op('agua', '2026-11-11', 'complete', 2));
    expect(lastSkipUntil('r2')).toEqual(TOMORROW);
  });

  it('"Feito" da notificação marca o dia do lembrete', async () => {
    await todayReminderService.savePlan(plan());
    await todayReminderService.markDone('user-1', 'ler', '2026-11-10');
    expect(lastSkipUntil('r1')).toEqual(NEXT_WEEK);
  });

  it('plano de outra conta, ou hábito fora do plano: nada muda', async () => {
    await todayReminderService.savePlan(plan());
    await todayReminderService.onOpEnqueued({ ...op('ler', '2026-11-10'), userId: 'outra' });
    await todayReminderService.onOpEnqueued(op('apagado', '2026-11-10'));
    expect(mockSchedule).not.toHaveBeenCalled();
  });
});

it('marcações seguidas em hábitos diferentes não se apagam no plano', async () => {
  await todayReminderService.savePlan(plan());
  void todayReminderService.onOpEnqueued(op('ler', '2026-11-11'));
  void todayReminderService.onOpEnqueued(op('agua', '2026-11-11', 'complete', 2));
  await flushPromises(100);

  const saved = await savedPlan();
  expect(saved.habits[0].doneDays).toEqual(['2026-11-09', '2026-11-11']);
  expect(saved.habits[1].doneDays).toEqual(['2026-11-11']);
});
