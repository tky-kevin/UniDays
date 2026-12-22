// AIS 插件：把既有的 AisSyncService 包成 ImporterPlugin。
// configured=false 時 describe().available = false（例如非海大部署關掉 AIS）；其他匯入器不受影響。
import type { AisSyncService, SyncRecord } from '../ais/sync.js'
import { ImporterError } from './types.js'
import type {
  ImportedRecord,
  ImporterCompleteRequest,
  ImporterDescription,
  ImporterOutcome,
  ImporterPlugin,
  ImporterStartRequest,
  ImporterStartResult,
} from './types.js'

export interface AisImporterOptions {
  service: Pick<AisSyncService, 'start' | 'complete'>
  /** AIS 插件是否啟用；false 時插件仍存在但標示不可用。 */
  configured: boolean
}

function mapStatus(status: SyncRecord['status']): ImportedRecord['status'] {
  if (status === 'passed') return 'passed'
  if (status === 'failed') return 'failed'
  if (status === 'inProgress') return 'inProgress'
  return 'unknown'
}

export function toImportedRecord(record: SyncRecord): ImportedRecord {
  return {
    courseCode: record.code ?? null,
    courseName: record.name,
    credits: record.credits,
    score: record.score,
    category: null,
    term: record.term,
    status: mapStatus(record.status),
  }
}

export function createAisImporter(options: AisImporterOptions): ImporterPlugin {
  const id = 'ais'
  const label = '海大教務系統（AIS）'

  return {
    describe(): ImporterDescription {
      return {
        id,
        label,
        requiresCredentials: true,
        available: options.configured,
        unavailableReason: options.configured ? null : 'AIS 同步未啟用；請改用手動輸入或通用貼上',
      }
    },

    async start(request: ImporterStartRequest): Promise<ImporterStartResult> {
      try {
        const started = await options.service.start({
          userId: request.userId,
          account: request.account ?? '',
          password: request.password ?? '',
          source: request.source,
        })
        return {
          challengeId: started.syncId,
          challenge: {
            prompt: '請輸入驗證碼',
            imageDataUrl: started.captchaImage,
            expiresAt: started.expiresAt,
          },
          accountMasked: started.accountMasked,
          meta: { source: started.source },
        }
      } catch (error) {
        throw new ImporterError('IMPORTER_START_FAILED', id, error instanceof Error ? error.message : String(error), error)
      }
    },

    async complete(request: ImporterCompleteRequest): Promise<ImporterOutcome> {
      if (!request.challengeId || !request.answer) {
        throw new ImporterError('IMPORTER_COMPLETE_FAILED', id, '缺少 syncId 或驗證碼')
      }
      try {
        const result = await options.service.complete(request.userId, request.challengeId, request.answer)
        const warnings = result.outcome.warnings.slice()
        for (const item of result.outcome.unmatched) {
          warnings.push(`分類未確認：${item.courseName}${item.courseCode ? `（${item.courseCode}）` : ''}：${item.reason}`)
        }
        const department = result.outcome.profile?.department ?? null
        return {
          importerId: id,
          records: result.outcome.records.map(toImportedRecord),
          warnings,
          school: '國立臺灣海洋大學',
          department,
          meta: {
            counts: result.outcome.counts,
            dataSyncedAt: result.outcome.dataSyncedAt,
            unmatched: result.outcome.unmatched,
            persisted: result.persisted,
          },
        }
      } catch (error) {
        throw new ImporterError('IMPORTER_COMPLETE_FAILED', id, error instanceof Error ? error.message : String(error), error)
      }
    },
  }
}
