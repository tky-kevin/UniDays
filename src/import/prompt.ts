import type { ImportKind } from './schema'

export interface ImportPromptContext {
  kind: ImportKind
  school?: string | null
  term?: string | null
}

const RECORDS_EXAMPLE = `{"schema":"unidays.import/v1","kind":"records","school":null,"term":"115-1",
 "items":[{"courseCode":null,"courseName":"微積分","credits":3,"score":85,"grade":null,
            "outcome":"numeric","type":"必修","status":"passed","sectionId":null,
            "instructors":["許玉平"],"slots":[{"weekday":2,"periodCode":"11","room":null}]}],
 "warnings":[]}`

const PLAN_EXAMPLE = `{"schema":"unidays.import/v1","kind":"plan","school":null,"term":"115-1",
 "items":[{"courseCode":"B5701","courseName":"資料結構","credits":3,"score":null,"grade":null,
            "outcome":null,"type":"必修","status":"planned","sectionId":null,
            "instructors":[],"slots":[]}],
 "warnings":[]}`

/** 成績單／課表轉換提示詞：讓任一 AI 助理輸出可被 unidays.import/v1 驗證的 JSON。 */
export function buildImportPrompt(context: ImportPromptContext): string {
  const what = context.kind === 'plan' ? '課表（預計要修的課）' : '成績單（已修過的課與成績）'
  return [
    `你是選課資料整理助手。請從我附上的${what}截圖或 PDF 擷取資料，輸出 JSON。`,
    '',
    `學校：${context.school ?? '（未指定）'}`,
    `學期：${context.term ?? '（未指定）'}`,
    '',
    '規則：',
    '- 不確定就先問我，不要猜；不要發明課號或學分。',
    '- 學分必須盡量從成績單擷取；真的看不到時填 null，不要自行編造。',
    '- 有數字成績時：score 填 0–100 數字、outcome 填 "numeric"；沒有數字成績時 score 填 null。',
    '- outcome 只填 numeric／passed／failed／unpublished／exempt／withdrawn 或 null。',
    '- status 只填 passed／failed／inProgress／planned／transfer／waived／unknown。',
    '- 這份資料只記錄課程與成績，不要輸出分類；分類由平台規則決定。',
    '- 同一門課重複出現請合併。',
    '- 一次最多 500 筆。',
    '- 只輸出一個 JSON code block，後面加一行摘要。',
    '',
    '格式：',
    '```json',
    context.kind === 'plan' ? PLAN_EXAMPLE : RECORDS_EXAMPLE,
    '```',
  ].join('\n')
}
