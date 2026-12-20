// 套用 db/seed/*.sql，並把 db/seed/rules/*.json 建成官方 published 規則。
// 用法：node --import tsx scripts/db/seed.mjs  （需要 DATABASE_URL，會讀 .env.local）
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { loadDatabaseEnv } from "./load-env.mjs";
import { seedDevStudent } from "./seed-dev-student.mjs";
import { validateRule } from "../../src/rules/schema.ts";

const root = process.cwd();
const connectionString = loadDatabaseEnv(root);
const client = new pg.Client({ connectionString });

const RULE_FILES = [
  { id: "cse-113-day", file: "113-cse.json" },
  { id: "mmd-115-day", file: "115-mmd.json" },
];

function contentHash(raw) {
  return "sha256:" + createHash("sha256").update(raw).digest("hex");
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  }
  return value;
}

function samePayload(left, right) {
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}

async function main() {
  await client.connect();

  for (const sql of readdirSync(path.join(root, "db/seed")).filter((f) => f.endsWith(".sql")).sort()) {
    await client.query(readFileSync(path.join(root, "db/seed", sql), "utf8"));
    console.log("seed ok:", sql);
  }

  for (const sample of RULE_FILES) {
    const raw = readFileSync(path.join(root, "db/seed/rules", sample.file), "utf8");
    const parsed = JSON.parse(raw);
    const validation = validateRule(parsed);
    if (!validation.ok) {
      throw new Error(`${sample.file} 規則格式不合法：${validation.problems.map((p) => `${p.field} ${p.reason}`).join("；")}`);
    }
    const rule = validation.rule;
    const hash = contentHash(JSON.stringify(rule));
    const existing = await client.query(
      `select payload, base_rule_content_hash from rules where id = $1`,
      [sample.id],
    );
    if (existing.rowCount > 0) {
      const same = samePayload(existing.rows[0].payload, rule);
      if (!same) {
        throw new Error(`${sample.id} 已存在但內容與 db/seed/rules/${sample.file} 不同；請跑 npm run db:reset 重建開發資料庫`);
      }
      console.log("skip (already seeded):", sample.id);
      continue;
    }
    await client.query(
      `insert into rules
         (id, owner_id, name, school, total_credits, passing_score, payload, status, visibility,
          base_rule_content_hash, published_at)
       values ($1, null, $2, $3, $4, $5, $6::jsonb, 'published', 'public', $7, now())`,
      [sample.id, rule.name, rule.school ?? null, rule.totalCredits, rule.passingScore, JSON.stringify(rule), hash],
    );
    console.log("seeded official rule:", sample.id);
  }

  await seedDevStudent(client, root);
  await client.end();
}

main().catch(async (error) => {
  console.error("seed failed:", error.message);
  try {
    await client.end();
  } catch {}
  process.exit(1);
});
