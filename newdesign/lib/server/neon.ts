import "server-only";
import { neon } from "@neondatabase/serverless";

export function neonDatabase(databaseUrl: string, signal: AbortSignal, timeout = 8_000) {
  return neon(databaseUrl, { fetchOptions: { signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]) } });
}

export function configuredNeon(signal: AbortSignal) {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("Neon database is not configured");
  return neonDatabase(url, signal, 20_000);
}
