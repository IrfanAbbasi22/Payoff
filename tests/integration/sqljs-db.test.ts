import { memoryStore, openSqlJsTestDatabase } from '../fixtures/testDb';

describe('sql.js adapter (browser build)', () => {
  it('migrates, persists to the store and reopens with the same data', async () => {
    const store = memoryStore();
    const db = await openSqlJsTestDatabase(store);
    await db.run("INSERT INTO app_settings (key, value_json) VALUES ('theme', '\"dark\"')");
    await db.flush();
    expect(store.saves).toBeGreaterThan(0);
    db.close();

    const again = await openSqlJsTestDatabase(memoryStore(store.bytes));
    expect(await again.first<{ value_json: string }>("SELECT value_json FROM app_settings WHERE key = 'theme'")).toEqual({ value_json: '"dark"' });
    expect((await again.first<{ user_version: number }>('PRAGMA user_version'))?.user_version).toBe(10);
    again.close();
  });

  it('keeps foreign keys on after saving', async () => {
    const db = await openSqlJsTestDatabase();
    await db.run("INSERT INTO app_settings (key, value_json) VALUES ('a', '1')");
    await db.flush();
    expect((await db.first<{ foreign_keys: number }>('PRAGMA foreign_keys'))?.foreign_keys).toBe(1);
    db.close();
  });

  it('rolls back a failed transaction and serializes concurrent calls', async () => {
    const db = await openSqlJsTestDatabase();
    await expect(
      db.transaction(async (tx) => {
        await tx.run("INSERT INTO app_settings (key, value_json) VALUES ('x', '1')");
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await db.first("SELECT * FROM app_settings WHERE key = 'x'")).toBeNull();

    // A query issued while a transaction is running waits for it instead of joining it.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const tx = db.transaction(async (t) => {
      await t.run("INSERT INTO app_settings (key, value_json) VALUES ('y', '1')");
      await gate;
      throw new Error('undo');
    });
    const read = db.first("SELECT * FROM app_settings WHERE key = 'y'");
    release();
    await expect(tx).rejects.toThrow('undo');
    expect(await read).toBeNull();
    db.close();
  });
});
