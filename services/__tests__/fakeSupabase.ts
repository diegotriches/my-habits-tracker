// services/__tests__/fakeSupabase.ts
//
// Supabase falso, em memória, para testar serviços sem rede. Cobre só o que
// eles usam: a tabela `completions` (select/insert/update/delete com eq, gte,
// lte e limit), `rpc` e `auth.getSession`. Datas ISO em UTC se comparam como
// texto, então gte/lte funcionam como no banco.

type Row = Record<string, unknown>;
type DbError = { code?: string; message: string };
type Filter = (row: Row) => boolean;

export interface FakeDb {
  completions: Row[];
  /** Erro devolvido pela próxima operação no banco (some depois de usado). */
  nextError: DbError | null;
  /** Erro devolvido por todas as operações até ser limpo (ex.: sem rede). */
  stickyError: DbError | null;
  userId: string | null;
  rpc: jest.Mock;
}

export function createFakeDb(): FakeDb {
  return {
    completions: [],
    nextError: null,
    stickyError: null,
    userId: 'user-1',
    rpc: jest.fn(() => Promise.resolve({ data: null, error: null })),
  };
}

/** Erro sem `code`: é como o supabase-js entrega falta de conexão. */
export const NETWORK_ERROR: DbError = { message: 'Network request failed' };

let nextId = 1;

export function createFakeSupabase(db: FakeDb) {
  const takeError = (): DbError | null => {
    if (db.stickyError) return db.stickyError;
    const error = db.nextError;
    db.nextError = null;
    return error;
  };

  function from(table: string) {
    if (table !== 'completions') throw new Error(`tabela não simulada: ${table}`);
    const filters: Filter[] = [];
    let op: 'select' | 'delete' | 'update' = 'select';
    let payload: Row | null = null;
    const matches = (row: Row) => filters.every((f) => f(row));

    const run = (limit?: number) => {
      const error = takeError();
      if (error) return { data: null, error };
      if (op === 'delete') {
        db.completions = db.completions.filter((r) => !matches(r));
        return { data: null, error: null };
      }
      if (op === 'update') {
        for (const r of db.completions) if (matches(r)) Object.assign(r, payload);
        return { data: null, error: null };
      }
      const rows = db.completions.filter(matches);
      return { data: limit === undefined ? rows : rows.slice(0, limit), error: null };
    };

    const query = {
      select: () => ((op = 'select'), query),
      delete: () => ((op = 'delete'), query),
      update: (values: Row) => ((op = 'update'), (payload = values), query),
      insert: (row: Row) => {
        const error = takeError();
        if (!error) db.completions.push({ id: `c${nextId++}`, ...row });
        return Promise.resolve({ data: null, error });
      },
      eq: (col: string, value: unknown) => (filters.push((r) => r[col] === value), query),
      gte: (col: string, value: string) => (filters.push((r) => String(r[col]) >= value), query),
      lte: (col: string, value: string) => (filters.push((r) => String(r[col]) <= value), query),
      limit: (n: number) => Promise.resolve(run(n)),
      then: (
        resolve: (value: ReturnType<typeof run>) => unknown,
        reject?: (reason: unknown) => unknown
      ) => Promise.resolve(run()).then(resolve, reject),
    };
    return query;
  }

  return {
    from,
    rpc: (...args: unknown[]) => db.rpc(...args),
    auth: {
      getSession: () =>
        Promise.resolve({
          data: { session: db.userId ? { user: { id: db.userId } } : null },
        }),
    },
  };
}

/** Promessa que o teste resolve quando quiser (para simular chamadas lentas). */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

/** Deixa as promessas pendentes andarem (várias voltas da fila de microtarefas). */
export async function flushPromises(times = 20): Promise<void> {
  for (let i = 0; i < times; i++) await Promise.resolve();
}
