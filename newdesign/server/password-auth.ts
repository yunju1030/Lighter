import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { database, transaction } from "./db";

const derive = promisify(scrypt);
const requests = new Map<string, { count: number; until: number }>();
const saltFallback = randomBytes(16).toString("hex");
let inFlight = 0;

export async function authorizePassword(input: Partial<Record<string, unknown>>) {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 128) return null;

  const now = Date.now();
  for (const [key, attempt] of requests) if (attempt.until <= now) requests.delete(key);
  const attempt = requests.get(email) ?? { count:0, until:now+60_000 };
  if (attempt.count >= 6 || inFlight >= 4 || (!requests.has(email) && requests.size >= 5000)) return null;
  requests.set(email,{ ...attempt, count:attempt.count+1 });
  inFlight += 1;
  try {
    if (input.mode === "signup") {
      const userId = "email:" + randomUUID();
      const salt = randomBytes(16).toString("hex");
      const passwordHash = ((await derive(password,salt,64)) as Buffer).toString("hex");
      await transaction(async (db) => {
        await db.query("INSERT INTO lighter_users(id,name,email) VALUES($1,$2,$2)",[userId,email]);
        await db.query("INSERT INTO lighter_password_accounts(user_id,email,salt,password_hash) VALUES($1,$2,$3,$4)",[userId,email,salt,passwordHash]);
      });
      return { id:userId, email, name:email, justRegistered:true };
    }
    const { rows:[account] } = await database().query<{ user_id:string; salt:string; password_hash:string }>(
      "SELECT user_id,salt,password_hash FROM lighter_password_accounts WHERE email=$1",[email]);
    const actual = await derive(password,account?.salt ?? saltFallback,64) as Buffer;
    const expected = account ? Buffer.from(account.password_hash,"hex") : Buffer.alloc(64);
    return expected.length === actual.length && timingSafeEqual(actual,expected) && account
      ? { id:account.user_id, email, name:email } : null;
  } catch {
    return null;
  } finally {
    inFlight -= 1;
  }
}
