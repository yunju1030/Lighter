import pg from "pg";
const state = globalThis as typeof globalThis & { lighterPool?: pg.Pool };
export function database() {
  return state.lighterPool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 6000 });
}
export async function transaction<T>(run: (client: pg.PoolClient) => Promise<T>) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
