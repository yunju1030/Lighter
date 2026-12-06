import { database, transaction } from "./db";

export async function saveGoogleAccount(id: string, name?: string | null, email?: string | null) {
  return transaction(async (db) => {
    const profile = [id, name, email];
    const inserted = await db.query("INSERT INTO lighter_users(id,name,email) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING RETURNING id", profile);
    if (inserted.rowCount) return true;
    await db.query("UPDATE lighter_users SET name=$2, email=$3 WHERE id=$1", profile);
    return false;
  });
}

let welcomeSchema: Promise<void> | undefined;

export async function claimSignupWelcome(userId: string) {
  welcomeSchema ??= transaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(45916205)");
    const { rows: [table] } = await db.query("SELECT to_regclass('lighter_signup_welcomes') IS NOT NULL AS ready");
    if (!table.ready) await db.query(`CREATE TABLE lighter_signup_welcomes (
      user_id text PRIMARY KEY REFERENCES lighter_users(id) ON DELETE CASCADE
    )`);
  }).catch((error) => { welcomeSchema = undefined; throw error; });
  await welcomeSchema;
  const result = await database().query("INSERT INTO lighter_signup_welcomes(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING RETURNING user_id", [userId]);
  return result.rowCount === 1;
}
