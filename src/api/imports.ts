// 匯入 API client：`POST /api/me/imports` 與批次撤銷 `DELETE /api/me/imports/{batchId}`。
import { apiFetch } from './client'
import type { ImportPayload } from '../import/schema'

export interface CommitImportResult {
  batchId: string
  added: number
  updated: number
  skipped: number
}

export function commitImport(payload: ImportPayload, indexes: readonly number[], source = 'paste'): Promise<CommitImportResult> {
  return apiFetch<CommitImportResult>('/api/me/imports', {
    method: 'POST',
    body: JSON.stringify({ payload, indexes, source }),
  })
}

export function undoImport(batchId: string): Promise<{ batchId: string; undone: boolean; removed: number; restored: number }> {
  return apiFetch(`/api/me/imports/${encodeURIComponent(batchId)}`, { method: 'DELETE' })
}

import type { ImportPreview } from '../import/preview'

export interface ImportBatch {
  batchId: string
  source: string
  summary: { added?: number; updated?: number; skipped?: number } | null
  createdAt: string
  undoneAt: string | null
}

export function previewImport(payload: ImportPayload): Promise<{ payload: ImportPayload; preview: ImportPreview }> {
  return apiFetch<{ payload: ImportPayload; preview: ImportPreview }>('/api/me/imports/preview', {
    method: 'POST',
    body: JSON.stringify({ payload }),
  })
}

export async function listImports(): Promise<ImportBatch[]> {
  const data = await apiFetch<{ batches: ImportBatch[] }>('/api/me/imports')
  return data.batches
}
