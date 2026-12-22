// 匯入面板模型（I3）：三選項（手動輸入／通用貼上／海大教務系統）＋ AI 啟動器。
// 設計依據：docs/requirements/iteration-3-scope.md §5、docs/design/ui-ux-spec-v2.md「I3 UI 更新」。
import { buildImportPrompt } from './prompt'
import type { ImportPromptContext } from './prompt'
import type { PreviewEntry } from './preview'

export type ImportChannelId = 'manual' | 'paste' | 'ais'

export interface ImportChannelCard {
  id: ImportChannelId
  label: string
  description: string
  available: boolean
  unavailableReason: string | null
  actionLabel: string
}

export interface ImportChannelContext {
  aisAvailable: boolean
  aisUnavailableReason?: string | null
}

export const IMPORT_PRIVACY_NOTE =
  '截圖或 PDF 只會交給你自己選擇的 AI 助理處理；本系統不會收到原始檔案，只接收你貼回的 JSON。'

/** 三張選項卡：手動與貼上永遠可用；AIS 依部署狀態顯示可用性與原因。 */
export function describeImportChannels(context: ImportChannelContext): ImportChannelCard[] {
  return [
    {
      id: 'manual',
      label: '手動輸入',
      description: '一筆一筆填課名、學分、成績；不需要任何外部服務。',
      available: true,
      unavailableReason: null,
      actionLabel: '新增一筆',
    },
    {
      id: 'paste',
      label: '通用貼上',
      description: '貼上 JSON 或讓自己的 AI 助理整理截圖後貼回；任何學校都能用。',
      available: true,
      unavailableReason: null,
      actionLabel: '貼上 JSON',
    },
    {
      id: 'ais',
      label: '海大教務系統',
      description: '用 AIS 帳密與驗證碼同步成績；只在設定過 AIS 的部署出現。',
      available: context.aisAvailable,
      unavailableReason: context.aisAvailable ? null : context.aisUnavailableReason ?? '尚未設定海大教務系統（AIS）',
      actionLabel: '登入 AIS 同步',
    },
  ]
}

export type AiTargetId = 'chatgpt' | 'claude' | 'gemini' | 'other'

export interface AiTarget {
  id: AiTargetId
  label: string
  /** 能否用網址預填提示詞（best effort；手機上不一定會帶進 app）。 */
  supportsPrefill: boolean
  baseUrl: string | null
}

export const AI_TARGETS: readonly AiTarget[] = [
  { id: 'chatgpt', label: 'ChatGPT', supportsPrefill: true, baseUrl: 'https://chatgpt.com/' },
  { id: 'claude', label: 'Claude', supportsPrefill: true, baseUrl: 'https://claude.ai/new' },
  { id: 'gemini', label: 'Gemini', supportsPrefill: false, baseUrl: 'https://gemini.google.com/app' },
  { id: 'other', label: '其他 AI 助理', supportsPrefill: false, baseUrl: null },
]

export interface AiLaunchPlan {
  target: AiTargetId
  label: string
  /** 永遠可用的主動作：複製這段提示詞。 */
  copyText: string
  /** 次動作：支援時才有的開啟連結。 */
  launchUrl: string | null
  note: string | null
}

/** 產生「複製提示詞 ＋ 開啟 AI」的啟動資訊；主路徑永遠是複製，不依賴深連結。 */
export function buildAiLaunch(targetId: AiTargetId, context: ImportPromptContext): AiLaunchPlan {
  const target = AI_TARGETS.find((item) => item.id === targetId) ?? AI_TARGETS[AI_TARGETS.length - 1]
  const prompt = buildImportPrompt(context)
  if (target.id === 'chatgpt' || target.id === 'claude') {
    return {
      target: target.id,
      label: target.label,
      copyText: prompt,
      launchUrl: `${target.baseUrl}?q=${encodeURIComponent(prompt)}`,
      note: '若開啟後提示詞沒帶入（手機 app 較常見），請貼上剛才複製的提示詞。',
    }
  }
  if (target.id === 'gemini') {
    return {
      target: 'gemini',
      label: target.label,
      copyText: prompt,
      launchUrl: target.baseUrl,
      note: 'Gemini 不支援用網址預填提示詞：請先複製提示詞，再開啟 Gemini 貼上。',
    }
  }
  return {
    target: 'other',
    label: target.label,
    copyText: prompt,
    launchUrl: null,
    note: '請複製提示詞，貼到你的 AI 助理，並在助理中附上截圖或 PDF。',
  }
}

/** 使用者勾選要匯入的項目：只收 add/update、依原順序、重複的 index 只算一次。 */
export function selectEntriesForImport(entries: readonly PreviewEntry[], selectedIndexes: readonly number[]): PreviewEntry[] {
  const wanted = new Set(selectedIndexes)
  return entries.filter(
    (entry) => wanted.has(entry.index) && (entry.action === 'add' || entry.action === 'update'),
  )
}
