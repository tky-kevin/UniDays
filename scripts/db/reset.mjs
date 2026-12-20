// 清空 public schema，讓 migrate + seed 從零重建開發資料庫。
// 這是破壞性操作：沒有 --yes 不會執行。
// 用法：npm run db:reset（或 node scripts/db/reset.mjs --yes）
import pg from "pg";
import { loadDatabaseEnv } from "./load-env.mjs";

if (!process.argv.includes("--yes")) {
  console.error("會刪除 public schema 的所有資料；確定要重建請加 --yes（或跑 npm run db:reset）。");
  process.exit(1);
}

const connectionString = loadDatabaseEnv(process.cwd());
const client = new pg.Client({ connectionString });

try {
  await client.connect();
  await client.query("drop schema public cascade");
  await client.query("create schema public");
  await client.query("grant usage on schema public to public");
  console.log("public schema 已重建；接著跑 migrate 與 seed。");
} catch (error) {
  console.error("reset failed:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
