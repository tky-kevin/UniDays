// 開發用學生：提供一份有修課紀錄的 demo 學生（dev-student）。
// 紀錄寫入新 records 表；分類由規則引擎依規則決定，不再 seed 舊 category/tags。
// 資料來源：113 級資工學生（我的 Google 帳號）的 58 筆修課紀錄，成績統一 80 分（1 筆 0 學分英文畢業門檻為抵免）。
import { readFileSync } from "node:fs";
import path from "node:path";

const DEV_USER = {
  googleSub: "dev-student",
  email: "dev-student@example.edu",
  displayName: "113級資工學生",
  deptId: "cse",
  entryYear: 113,
  program: "day",
};

export async function seedDevStudent(client, root = process.cwd()) {
  const records = JSON.parse(
    readFileSync(path.join(root, "db/seed/dev-student-records.json"), "utf8"),
  );

  const user = await client.query(
    `insert into users (google_sub, email, role, display_name, dept_id, entry_year, program)
     values ($1, $2, 'student', $3, $4, $5, $6)
     on conflict (google_sub) do update
       set display_name = excluded.display_name, dept_id = excluded.dept_id,
           entry_year = excluded.entry_year, program = excluded.program
     returning user_id`,
    [DEV_USER.googleSub, DEV_USER.email, DEV_USER.displayName, DEV_USER.deptId, DEV_USER.entryYear, DEV_USER.program],
  );
  const userId = user.rows[0].user_id;

  for (const record of records) {
    await client.query(
      `insert into records
         (user_id, record_key, code, name, credits, status, term, score, grade, type, outcome, raw, source, synced_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, null, $9, $10, $11, 'seed', now())
       on conflict (user_id, record_key) do update
         set code = excluded.code, name = excluded.name, credits = excluded.credits,
             status = excluded.status, term = excluded.term, score = excluded.score,
             type = excluded.type, outcome = excluded.outcome, raw = excluded.raw,
             source = 'seed', synced_at = now(), updated_at = now()`,
      [
        userId,
        record.recordKey,
        record.courseCode ?? null,
        record.courseName ?? record.courseCode,
        record.credits,
        record.status ?? "unknown",
        record.term ?? null,
        record.score ?? null,
        record.type ?? null,
        record.outcome ?? null,
        JSON.stringify({ source: "dev-seed" }),
      ],
    );
  }

  // 移除不在 fixtures 裡的舊種子紀錄，重跑 seed 才會收斂到同一組資料（保留 AIS／手動紀錄）。
  await client.query(
    `delete from records where user_id = $1 and source = 'seed' and not (record_key = any($2::text[]))`,
    [userId, records.map((record) => record.recordKey)],
  );

  await client.query(
    `insert into student_sync_state (user_id, last_success_at, last_attempt_at, last_result)
     values ($1, now(), now(), 'ok')
     on conflict (user_id) do update
       set last_success_at = now(), last_attempt_at = now(), last_result = 'ok', last_error_code = null`,
    [userId],
  );

  // 預設選用官方 cse 規則；第一次使用時 API 會自動建立個人副本。
  const rule = await client.query(`select id from rules where id = 'cse-113-day'`);
  if (rule.rowCount > 0) {
    await client.query(
      `insert into user_rule_selections (user_id, rule_id, updated_at)
       values ($1, 'cse-113-day', now())
       on conflict (user_id) do update set rule_id = excluded.rule_id, updated_at = now()`,
      [userId],
    );
  }

  console.log(`seed dev student: ${DEV_USER.googleSub}（${DEV_USER.displayName}，${records.length} 筆紀錄、${DEV_USER.deptId}-${DEV_USER.entryYear}）`);
  return { userId, recordCount: records.length };
}
