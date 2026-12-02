import AsyncStorage from '@react-native-async-storage/async-storage';
import { completionOutbox } from '../completionOutbox';
import { local } from '../../utils/__tests__/testHelpers';
import type { CompletionOp } from '@/utils/completionOps';
import { createFakeDb, createFakeSupabase, flushPromises, NETWORK_ERROR } from './fakeSupabase';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
// Getters: as fábricas sobem para o topo do arquivo, antes das constantes.
jest.mock('../supabase', () => ({
  get supabase() {
    return mockSupabase;
  },
}));
jest.mock('../streakService', () => ({
  streakService: { recalculateStreak: (habitId: string) => mockRecalculate(habitId) },
}));
jest.mock('../todayReminderService', () => ({
  todayReminderService: { onOpEnqueued: () => Promise.resolve() },
}));

const mockDb = createFakeDb();
const mockSupabase = createFakeSupabase(mockDb);
const mockRecalculate = jest.fn((_habitId: string) => Promise.resolve());

type OpInput = Omit<CompletionOp, 'id' | 'createdAt'>;
const op = (day: string, overrides: Partial<OpInput> = {}): OpInput => ({
  userId: 'user-1',
  habitId: 'h1',
  day,
  kind: 'complete',
  completedAt: local(day).toISOString(),
  value: null,
  ...overrides,
});

const row = (habitId: string, day: string, time = '12:00', value: number | null = null) => ({
  id: `${habitId}-${day}-${time}`,
  habit_id: habitId,
  completed_at: local(day, time).toISOString(),
  value_achieved: value,
});

/** Acompanha se a promessa já se resolveu, sem esperar por ela. */
function track<T>(promise: Promise<T>) {
  const state: { settled: boolean; value?: T } = { settled: false };
  void promise.then((value) => Object.assign(state, { settled: true, value }));
  return state;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  mockDb.completions = [];
  mockDb.nextError = null;
  mockDb.stickyError = null;
  mockDb.userId = 'user-1';
  mockRecalculate.mockClear();
  // Os descartes logam um erro de propósito; aqui, só poluiriam a saída.
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(async () => {
  // Nenhum envio fica pela metade para o teste seguinte.
  mockDb.stickyError = null;
  await completionOutbox.flush();
  jest.restoreAllMocks();
});

describe('envio', () => {
  it('marcar grava a conclusão, recalcula o streak e só então resolve', async () => {
    await expect(completionOutbox.enqueue(op('2026-11-10'))).resolves.toBe('synced');
    expect(mockDb.completions).toHaveLength(1);
    expect(mockDb.completions[0]).toMatchObject({ habit_id: 'h1', value_achieved: null });
    expect(mockRecalculate).toHaveBeenCalledWith('h1');
    expect(await completionOutbox.pendingCount()).toBe(0);
  });

  it('marcar um dia já concluído não duplica', async () => {
    mockDb.completions = [row('h1', '2026-11-10', '08:00')];
    await expect(completionOutbox.enqueue(op('2026-11-10'))).resolves.toBe('synced');
    expect(mockDb.completions).toHaveLength(1);
  });

  it('o dia é o local: 23h30 em São Paulo (02h30 UTC do dia seguinte) é o mesmo dia', async () => {
    mockDb.completions = [row('h1', '2026-11-10', '23:30')];
    await completionOutbox.enqueue(op('2026-11-10'));
    expect(mockDb.completions).toHaveLength(1);
  });

  it('meta numérica grava o valor final no registro do dia', async () => {
    mockDb.completions = [row('h1', '2026-11-10', '08:00', 1)];
    await completionOutbox.enqueue(op('2026-11-10', { value: 2.5 }));
    expect(mockDb.completions).toEqual([expect.objectContaining({ value_achieved: 2.5 })]);
  });

  it('desmarcar apaga o dia inteiro (inclusive duplicatas), e só ele', async () => {
    mockDb.completions = [
      row('h1', '2026-11-10', '08:00'),
      row('h1', '2026-11-10', '21:00'),
      row('h1', '2026-11-09'),
      row('h2', '2026-11-10'),
    ];
    await completionOutbox.enqueue(op('2026-11-10', { kind: 'uncomplete' }));
    expect(mockDb.completions.map((c) => c.id)).toEqual([
      'h1-2026-11-09-12:00',
      'h2-2026-11-10-12:00',
    ]);
  });
});

describe('sem conexão', () => {
  it('a operação fica na fila e a promessa espera; ao reconectar, é enviada', async () => {
    mockDb.stickyError = NETWORK_ERROR;
    const result = track(completionOutbox.enqueue(op('2026-11-10')));
    await flushPromises();

    expect(result.settled).toBe(false); // sem rede não é erro: a UI não reverte
    expect(await completionOutbox.getPendingOps('user-1')).toHaveLength(1);

    mockDb.stickyError = null;
    await completionOutbox.flush();
    expect(result).toEqual({ settled: true, value: 'synced' });
    expect(mockDb.completions).toHaveLength(1);
  });

  it('token expirado (PGRST3xx) também espera, em vez de descartar', async () => {
    mockDb.stickyError = { code: 'PGRST301', message: 'JWT expired' };
    const result = track(completionOutbox.enqueue(op('2026-11-10')));
    await flushPromises();
    expect(result.settled).toBe(false);
  });

  it('vale a última: marcar e desmarcar o mesmo dia deixa uma operação só', async () => {
    mockDb.stickyError = NETWORK_ERROR;
    const first = track(completionOutbox.enqueue(op('2026-11-10')));
    const second = completionOutbox.enqueue(op('2026-11-10', { kind: 'uncomplete' }));
    await flushPromises();

    expect(first).toEqual({ settled: true, value: 'superseded' });
    const pending = await completionOutbox.getPendingOps('user-1');
    expect(pending.map((o) => o.kind)).toEqual(['uncomplete']);

    mockDb.stickyError = null;
    await completionOutbox.flush();
    await expect(second).resolves.toBe('synced');
    expect(mockDb.completions).toHaveLength(0);
  });

  it('marcações simultâneas em hábitos diferentes não se perdem', async () => {
    mockDb.stickyError = NETWORK_ERROR;
    void completionOutbox.enqueue(op('2026-11-10', { habitId: 'a' }));
    void completionOutbox.enqueue(op('2026-11-10', { habitId: 'b' }));
    void completionOutbox.enqueue(op('2026-11-10', { habitId: 'c' }));
    await flushPromises(50);

    const pending = await completionOutbox.getPendingOps('user-1');
    expect(pending.map((o) => o.habitId).sort()).toEqual(['a', 'b', 'c']);
  });

  it('marcação feita durante um envio não some da fila', async () => {
    // O envio de "a" fica preso na rede enquanto "b" entra na fila.
    let releaseNetwork!: () => void;
    const original = mockSupabase.from;
    let held = false;
    mockSupabase.from = (table: string) => {
      const query = original(table);
      if (!held) {
        held = true;
        const limit = query.limit;
        query.limit = (n: number) =>
          new Promise((resolve) => (releaseNetwork = () => resolve(limit(n))));
      }
      return query;
    };
    try {
      const a = completionOutbox.enqueue(op('2026-11-10', { habitId: 'a' }));
      await flushPromises();
      const b = completionOutbox.enqueue(op('2026-11-10', { habitId: 'b' }));
      await flushPromises();
      releaseNetwork();
      await expect(a).resolves.toBe('synced');
      await expect(b).resolves.toBe('synced');
      expect(mockDb.completions.map((c) => c.habit_id).sort()).toEqual(['a', 'b']);
    } finally {
      mockSupabase.from = original;
    }
  });
});

describe('erros definitivos e outras contas', () => {
  it('hábito que não existe mais (23503): descarta e avisa para reverter', async () => {
    mockDb.nextError = { code: '23503', message: 'foreign key violation' };
    await expect(completionOutbox.enqueue(op('2026-11-10'))).resolves.toBe('dropped');
    expect(await completionOutbox.pendingCount()).toBe(0);
  });

  it('operação de outra conta não é enviada por esta sessão', async () => {
    await expect(completionOutbox.enqueue(op('2026-11-10', { userId: 'outra' }))).resolves.toBe(
      'dropped'
    );
    expect(mockDb.completions).toHaveLength(0);
  });

  it('sem sessão, nada é enviado (fica para depois)', async () => {
    mockDb.userId = null;
    const result = track(completionOutbox.enqueue(op('2026-11-10')));
    await flushPromises();
    expect(result.settled).toBe(false);
    expect(mockDb.completions).toHaveLength(0);

    mockDb.userId = 'user-1';
    await completionOutbox.flush();
    expect(result.value).toBe('synced');
  });

  it('getPendingOps só devolve as da conta pedida', async () => {
    mockDb.stickyError = NETWORK_ERROR;
    void completionOutbox.enqueue(op('2026-11-10'));
    await flushPromises();
    void completionOutbox.enqueue(op('2026-11-11', { userId: 'outra' }));
    await flushPromises();
    expect(await completionOutbox.getPendingOps('user-1')).toHaveLength(1);
    expect(await completionOutbox.getPendingOps('outra')).toHaveLength(1);
    expect(await completionOutbox.pendingCount()).toBe(2);
  });
});
