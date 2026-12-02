import AsyncStorage from '@react-native-async-storage/async-storage';
import { habitOrderService } from '../habitOrderService';
import { createFakeDb, createFakeSupabase, deferred, flushPromises } from './fakeSupabase';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
// Getters: as fábricas sobem para o topo do arquivo, antes das constantes.
jest.mock('../supabase', () => ({
  get supabase() {
    return mockSupabase;
  },
}));
jest.mock('../habitEvents', () => ({ emitHabitsChanged: () => mockEmitHabitsChanged() }));

const mockDb = createFakeDb();
const mockSupabase = createFakeSupabase(mockDb);
const mockEmitHabitsChanged = jest.fn();

const OK = { data: null, error: null };
const FAIL = { data: null, error: { message: 'Network request failed' } };

/** Ids enviados em cada chamada ao `set_habit_order`. */
const sentOrders = () =>
  mockDb.rpc.mock.calls.map(([name, args]) => {
    expect(name).toBe('set_habit_order');
    return (args as { habit_ids: string[] }).habit_ids;
  });

beforeEach(async () => {
  await AsyncStorage.clear();
  mockDb.rpc.mockReset();
  mockDb.rpc.mockImplementation(() => Promise.resolve(OK));
  mockEmitHabitsChanged.mockClear();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(async () => {
  mockDb.rpc.mockImplementation(() => Promise.resolve(OK));
  await habitOrderService.flush('user-1');
  jest.restoreAllMocks();
});

describe('save e flush', () => {
  it('envia a ordem, limpa a pendência e avisa as outras telas', async () => {
    await habitOrderService.save('user-1', ['c', 'a', 'b']);
    expect(sentOrders()).toEqual([['c', 'a', 'b']]);
    expect(await habitOrderService.pendingOrder('user-1')).toBeNull();
    expect(mockEmitHabitsChanged).toHaveBeenCalledTimes(1);
  });

  it('sem conexão, a ordem fica pendente e é enviada depois', async () => {
    mockDb.rpc.mockImplementation(() => Promise.resolve(FAIL));
    await habitOrderService.save('user-1', ['b', 'a']);
    expect(await habitOrderService.pendingOrder('user-1')).toEqual(['b', 'a']);
    expect(mockEmitHabitsChanged).not.toHaveBeenCalled();

    mockDb.rpc.mockImplementation(() => Promise.resolve(OK));
    await habitOrderService.flush('user-1');
    expect(sentOrders()).toEqual([
      ['b', 'a'],
      ['b', 'a'],
    ]);
    expect(await habitOrderService.pendingOrder('user-1')).toBeNull();
  });

  it('a pendência de outra conta não aparece nem é enviada (é descartada)', async () => {
    mockDb.rpc.mockImplementation(() => Promise.resolve(FAIL));
    await habitOrderService.save('outra', ['x']);
    mockDb.rpc.mockClear();

    expect(await habitOrderService.pendingOrder('user-1')).toBeNull();
    await habitOrderService.flush('user-1');
    expect(mockDb.rpc).not.toHaveBeenCalled();
    expect(await habitOrderService.pendingOrder('outra')).toBeNull();
  });

  it('arrastar de novo durante o envio: a última ordem é a que fica no banco', async () => {
    const firstCall = deferred<typeof OK>();
    mockDb.rpc.mockImplementationOnce(() => firstCall.promise);

    const first = habitOrderService.save('user-1', ['a', 'b', 'c']);
    await flushPromises();
    const second = habitOrderService.save('user-1', ['c', 'b', 'a']);
    await flushPromises();
    firstCall.resolve(OK);
    await Promise.all([first, second]);
    await habitOrderService.flush('user-1');

    const sent = sentOrders();
    expect(sent[0]).toEqual(['a', 'b', 'c']);
    expect(sent[sent.length - 1]).toEqual(['c', 'b', 'a']);
    expect(await habitOrderService.pendingOrder('user-1')).toBeNull();
  });

  it('flush sem pendência não chama o banco', async () => {
    await habitOrderService.flush('user-1');
    expect(mockDb.rpc).not.toHaveBeenCalled();
  });
});

describe('adoptLegacyOrder (ordem da versão antiga, só no aparelho)', () => {
  const habits = (sortOrder: number | null = null) =>
    ['a', 'b', 'c'].map((id) => ({ id, sort_order: sortOrder }));

  it('sem ordem no banco: adota a ordem local, sem ids que não existem mais', async () => {
    await AsyncStorage.setItem('habit_order', JSON.stringify(['c', 'apagado', 'a']));
    expect(await habitOrderService.adoptLegacyOrder('user-1', habits())).toEqual(['c', 'a']);
    await flushPromises();
    expect(sentOrders()).toEqual([['c', 'a']]);
    expect(await AsyncStorage.getItem('habit_order')).toBeNull();
  });

  it('com ordem já no banco: ignora a local, mas a apaga', async () => {
    await AsyncStorage.setItem('habit_order', JSON.stringify(['c', 'a']));
    expect(await habitOrderService.adoptLegacyOrder('user-1', habits(1))).toBeNull();
    expect(mockDb.rpc).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem('habit_order')).toBeNull();
  });

  it('sem ordem local, ou ilegível: null', async () => {
    expect(await habitOrderService.adoptLegacyOrder('user-1', habits())).toBeNull();
    await AsyncStorage.setItem('habit_order', '{não é json');
    expect(await habitOrderService.adoptLegacyOrder('user-1', habits())).toBeNull();
    expect(await AsyncStorage.getItem('habit_order')).toBeNull();
  });
});

it('clear apaga a pendência e a ordem antiga (logout)', async () => {
  mockDb.rpc.mockImplementation(() => Promise.resolve(FAIL));
  await habitOrderService.save('user-1', ['a']);
  await AsyncStorage.setItem('habit_order', JSON.stringify(['a']));
  await habitOrderService.clear();
  expect(await habitOrderService.pendingOrder('user-1')).toBeNull();
  expect(await AsyncStorage.getItem('habit_order')).toBeNull();
});
