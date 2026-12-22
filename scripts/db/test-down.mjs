// 測試 migration 鏈：在獨立臨時資料庫套用全部 migrations，驗證 0040 新舊 schema 切換，
// 再測試 0040 Down 會移除新資料表。不影響開發資料。
// 用法：npm run test:migrations
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { loadDatabaseEnv } from "./load-env.mjs";
import { upSection } from "./migration-file.mjs";

const root = process.cwd();
const baseUrl = new URL(loadDatabaseEnv(root));
const adminUrl = new URL(baseUrl);
adminUrl.pathname = "/postgres";
const dbName = `planner_i3_down_${Date.now()}`;
const testUrl = new URL(baseUrl);
testUrl.pathname = `/${dbName}`;

function downSection(raw) {
  const text = raw.replace(/^\uFEFF/, "");
  const marker = text.search(/^--\s*Down Migration\s*$/im);
  return marker === -1 ? "" : text.slice(marker).replace(/^--\s*Down Migration\s*$/im, "");
}

const dir = path.join(root, "db/migrations");
const files = readdirSync(dir).filter((file) => file.endsWith(".sql")).sort();
const read = (file) => readFileSync(path.join(dir, file), "utf8");

const NEW_TABLES = [
  "rules",
  "records",
  "assignments",
  "checklist_states",
  "plans",
  "plan_items",
  "user_rule_selections",
];
const REMOVED_TABLES = [
  "department_admins",
  "rule_bundles",
  "rule_versions",
  "rule_sources",
  "rule_clauses",
  "review_records",
  "test_runs",
  "requirement_models",
  "course_classifications",
  "record_course_links",
  "course_aliases",
  "subject_overrides",
  "student_records",
  "student_overrides",
  "student_condition_overrides",
  "student_plans",
];

async function existingTables(client, names) {
  const result = await client.query(
    `select table_name from information_schema.tables
      where table_schema = 'public' and table_name = any($1::text[])`,
    [names],
  );
  return result.rows.map((row) => row.table_name);
}

const admin = new pg.Client({ connectionString: adminUrl.toString() });
let client;
let failed = false;
try {
  await admin.connect();
  await admin.query(`create database ${dbName}`);
  client = new pg.Client({ connectionString: testUrl.toString() });
  await client.connect();
  for (const file of files) {
    await client.query(upSection(read(file)));
  }
  console.log(`up: ${files.length} migrations applied`);

  const foundNew = await existingTables(client, NEW_TABLES);
  for (const table of NEW_TABLES) {
    if (!foundNew.includes(table)) {
      throw new Error(`missing new table after up: ${table}`);
    }
  }
  const leftoverOld = await existingTables(client, REMOVED_TABLES);
  if (leftoverOld.length > 0) {
    throw new Error(`old tables left after 0040 up: ${leftoverOld.join(", ")}`);
  }
  console.log("up schema: new tables present, old tables removed");

  const migration0040 = files.find((file) => file.startsWith("0040-"));
  if (!migration0040) throw new Error("0040 migration not found");
  await client.query(downSection(read(migration0040)));
  const afterDown = await existingTables(client, NEW_TABLES);
  if (afterDown.length > 0) {
    throw new Error(`0040 down left tables behind: ${afterDown.join(", ")}`);
  }
  console.log("down 0040: new tables removed OK");
} catch (error) {
  failed = true;
  console.error("migration check failed:", error.message);
} finally {
  if (client) await client.end().catch(() => undefined);
  await admin.query(`drop database if exists ${dbName} with (force)`).catch(() => undefined);
  await admin.end().catch(() => undefined);
}
process.exit(failed ? 1 : 0);
