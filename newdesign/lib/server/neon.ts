import "server-only";
import { neon } from "@neondatabase/serverless";
import { database } from "../../server/db";

class Statement implements PromiseLike<Record<string, any>[]> {
  private execution?: Promise<Record<string, any>[]>;
  constructor(private parts: TemplateStringsArray, private values: unknown[], private signal: AbortSignal) {}

  private text(parameters: unknown[]): string {
    return this.parts.reduce((text, part, index) => {
      if (!index) return part;
      const value = this.values[index - 1];
      if (value instanceof Statement) return text + value.text(parameters) + part;
      parameters.push(value);
      return text + "$" + parameters.length + part;
    }, "");
  }

  then<TResult1 = Record<string, any>[], TResult2 = never>(
    resolve?: ((rows: Record<string, any>[]) => TResult1 | PromiseLike<TResult1>) | null,
    reject?: ((error: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    this.execution ??= this.run();
    return this.execution.then(resolve, reject);
  }

  private async run() {
    this.signal.throwIfAborted();
    const parameters: unknown[] = [];
    const result = await database().query(this.text(parameters), parameters);
    this.signal.throwIfAborted();
    return result.rows;
  }
}

export function neonDatabase(databaseUrl: string, signal: AbortSignal, timeout = 8_000) {
  return neon(databaseUrl, { fetchOptions: { signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]) } });
}

export function configuredNeon(signal: AbortSignal) {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("Neon database is not configured");
  if (!/^(?:localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(url).hostname)) return neonDatabase(url, signal, 20_000);
  // The same parameterized queries and nested fragments work against local PostgreSQL.
  return ((parts: TemplateStringsArray, ...values: unknown[]) => new Statement(parts, values, signal)) as unknown as ReturnType<typeof neonDatabase>;
}
