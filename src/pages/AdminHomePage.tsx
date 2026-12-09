import { useEffect, useState } from 'react'
import '../admin.css'
import { AdminShell } from '../components/AdminShell'
import { Alert } from '../components/Alert'
import { EmptyState } from '../components/EmptyState'
import { Skeleton } from '../components/Skeleton'
import * as adminApi from '../api/admin'
import type { AdminRuleListItem } from '../api/admin'
import { ProgressApiError } from '../data/mockProgress'
import { formatTime, statusLabel } from './adminShared'

export interface AdminHomeApi {
  listAdminRules: typeof adminApi.listAdminRules
  createDraft: typeof adminApi.createDraft
}

type View =
  | { status: 'loading' }
  | { status: 'ready'; items: AdminRuleListItem[] }
  | { status: 'error'; code: string; requestId: string | null; message: string; forbidden: boolean }

function attentionFor(item: AdminRuleListItem): { label: string; detail: string; href: string | null } | null {
  if (!item.latestVersionId) {
    return { label: '尚無版本', detail: '建立第一份草稿', href: null }
  }
  const query = `?versionId=${encodeURIComponent(item.latestVersionId)}`
  if (item.latestStatus === 'in-review') {
    return { label: '待核准', detail: item.latestVersionId, href: `/admin/review${query}` }
  }
  if (item.latestStatus === 'approved') {
    return { label: '待發布', detail: item.latestVersionId, href: `/admin/review${query}` }
  }
  if (item.latestStatus === 'draft') {
    return { label: '草稿待完成／送審', detail: item.latestVersionId, href: `/admin/validate${query}` }
  }
  return null
}

export default function AdminHomePage({ api = adminApi }: { api?: AdminHomeApi }) {
  const [view, setView] = useState<View>({ status: 'loading' })
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    document.title = '規則版本｜NTOUER Academic Planner（管理端）'
  }, [])

  useEffect(() => {
    let active = true
    setView({ status: 'loading' })
    api
      .listAdminRules()
      .then((data) => {
        if (active) setView({ status: 'ready', items: data.items })
      })
      .catch((reason: unknown) => {
        if (!active) return
        if (reason instanceof ProgressApiError) {
          setView({
            status: 'error',
            code: reason.code,
            requestId: reason.requestId,
            message: reason.message,
            forbidden: reason.code === 'AUTH_FORBIDDEN' || reason.code === 'AUTH_DEPT_OUT_OF_SCOPE',
          })
        } else {
          setView({
            status: 'error',
            code: 'INTERNAL',
            requestId: null,
            message: '發生未預期的錯誤，請稍後再試。',
            forbidden: false,
          })
        }
      })
    return () => {
      active = false
    }
  }, [api, reloadKey])

  const reload = () => setReloadKey((key) => key + 1)

  async function newDraft(item: AdminRuleListItem) {
    if (busyId) return
    setBusyId(item.bundleId)
    setError(null)
    try {
      const created = await api.createDraft(item.bundleId)
      window.location.href = `/admin/validate?versionId=${encodeURIComponent(created.versionId)}`
    } catch (reason) {
      setError(reason instanceof ProgressApiError ? reason.message : '建立草稿失敗，請稍後再試。')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <AdminShell active="home" subtitle="規則版本">
      <main id="main-content" className="page-width admin-main">
        <div className="admin-intro">
          <h2>規則版本</h2>
          <p>選一個規則包開始：建立新草稿 → 驗證與測試 → 送審 → 核准 → 發布。</p>
        </div>

        {view.status === 'loading' ? <Skeleton /> : null}

        {view.status === 'error' ? (
          <section className="state-panel" role="alert">
            <h2>{view.forbidden ? '你沒有管理端權限' : '無法載入規則版本'}</h2>
            <p>{view.message}</p>
            <p className="state-request-id">
              錯誤代碼：{view.code}｜請求編號：{view.requestId ?? '（未提供）'}
            </p>
            {view.code === 'AUTH_REQUIRED' ? (
              <a className="button-primary" href="/auth/google/start">
                用 Google 登入
              </a>
            ) : view.forbidden ? (
              <p className="empty-note">
                本機 demo 請把 <code>DEV_USER_SUB</code> 設成 <code>dev-admin</code>；正式環境請確認系所管理員指派。
              </p>
            ) : (
              <button type="button" className="button-secondary" onClick={reload}>
                重新載入
              </button>
            )}
          </section>
        ) : null}

        {view.status === 'ready' ? (
          <>
            {error ? (
              <Alert tone="danger" title="建立草稿失敗">
                {error}
              </Alert>
            ) : null}

            {view.items.length === 0 ? (
              <EmptyState title="目前沒有可管理的規則包" description="請先用種子資料建立 rule_bundles，或請系統管理員指派系所。" />
            ) : (
              <>
                {(() => {
                  const attention = view.items
                    .map((item) => ({ item, attention: attentionFor(item) }))
                    .filter((entry): entry is { item: AdminRuleListItem; attention: NonNullable<ReturnType<typeof attentionFor>> } => entry.attention !== null)
                  if (attention.length === 0) return null
                  return (
                    <section className="panel attention-panel" aria-labelledby="attention-heading">
                      <h3 id="attention-heading">需要我處理</h3>
                      <ul className="attention-list">
                        {attention.map(({ item, attention: entry }) => (
                          <li key={item.bundleId}>
                            <div>
                              <strong>{item.title}</strong>
                              <span>
                                {entry.label} · {entry.detail}
                              </span>
                            </div>
                            {entry.href ? (
                              <a className="text-link" href={entry.href}>
                                前往 →
                              </a>
                            ) : (
                              <span className="empty-note">用下方「建立新草稿」</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )
                })()}
              <ul className="rule-list" aria-label="規則包">
                {view.items.map((item) => {
                  const versionQuery = item.latestVersionId
                    ? `?versionId=${encodeURIComponent(item.latestVersionId)}`
                    : ''
                  const canEdit = item.allowedActions.some((action) =>
                    ['validate', 'test', 'submit'].includes(action),
                  )
                  const canReview = item.allowedActions.some((action) =>
                    ['approve', 'reject', 'publish'].includes(action),
                  )
                  return (
                    <li className="rule-card" key={item.bundleId}>
                      <div className="rule-head">
                        <div>
                          <h3>{item.title}</h3>
                          <p className="rule-id">
                            <code>{item.bundleId}</code>
                            <span>
                              {item.deptId}｜{item.entryYear} 學年度｜{item.program === 'night' ? '夜間' : '日間'}
                            </span>
                          </p>
                        </div>
                        {item.latestStatus ? (
                          <span className={`tag status-${item.latestStatus}`}>{statusLabel(item.latestStatus)}</span>
                        ) : (
                          <span className="tag">尚無版本</span>
                        )}
                      </div>

                      <dl className="admin-meta">
                        <div>
                          <dt>最新版本</dt>
                          <dd>{item.latestVersionId ?? '（尚無）'}</dd>
                        </div>
                        <div>
                          <dt>版本號</dt>
                          <dd>{item.latestVersionNo ?? '—'}</dd>
                        </div>
                        <div>
                          <dt>發布時間</dt>
                          <dd>{formatTime(item.publishedAt)}</dd>
                        </div>
                      </dl>

                      <div className="rule-actions">
                        {canEdit ? (
                          <a className="button-primary" href={`/admin/validate${versionQuery}`}>
                            繼續編輯／驗證
                          </a>
                        ) : null}
                        {canReview ? (
                          <a className="button-primary" href={`/admin/review${versionQuery}`}>
                            審核／發布
                          </a>
                        ) : null}
                        {!canEdit && !canReview && item.latestVersionId ? (
                          <a className="button-secondary inline-button" href={`/admin/review${versionQuery}`}>
                            查看版本
                          </a>
                        ) : null}
                        <button
                          type="button"
                          className="button-secondary inline-button"
                          disabled={busyId !== null}
                          onClick={() => void newDraft(item)}
                        >
                          {busyId === item.bundleId ? '建立中…' : '建立新草稿'}
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
              </>
            )}
          </>
        ) : null}
      </main>
    </AdminShell>
  )
}
