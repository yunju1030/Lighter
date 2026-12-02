import nextEnv from "@next/env";
import pg from "pg";
import { readdir, readFile } from "node:fs/promises";
nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL 설정이 필요합니다."); process.exit(1); }
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 8000 });
try {
  await client.connect();
  const folder = new URL("./", import.meta.url);
  for (const file of (await readdir(folder)).filter((name) => /^\d+_.+\.sql$/.test(name)).sort()) {
    const sql = (await readFile(new URL(file, folder), "utf8")).replace(/^\uFEFF/, "");
    await client.query(sql);
  }
  console.log("계정 저장 스키마 적용 완료");
} catch (error) {
  const hints = { "28P01": "인증 실패", "42501": "스키마 권한 부족", "42601": "SQL 문법 오류", "3D000": "데이터베이스 없음", ENOTFOUND: "서버 주소 확인 실패", ETIMEDOUT: "연결 시간 초과", ECONNREFUSED: "연결 거절" };
  console.error("마이그레이션 실패. " + (hints[error?.code] ?? "Neon 연결과 스키마 권한을 확인하세요."));
  process.exitCode = 1;
} finally { await client.end().catch(() => undefined); }



