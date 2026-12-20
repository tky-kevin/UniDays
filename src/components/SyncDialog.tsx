import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ProgressApiError } from '../data/mockProgress'
import { getProfile } from '../api/profile'
import { cancelAisSync, startAisSync, submitAisCaptcha } from '../api/sync'
import type { SyncResultData } from '../api/sync'
import { Alert } from './Alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { H4 } from '@/components/ui/typography'

// AIS 驗證碼是四碼英數字；格式不對就在前端擋掉，不要浪費一次後端往返。
const CAPTCHA_PATTERN = /^[0-9A-Za-z]{4}$/
// AIS 學號格式（登入端會 trim + 轉大寫）；與後端 ACCOUNT_PATTERN 一致。
const ACCOUNT_PATTERN = /^[A-Za-z0-9]{4,32}$/

type Stage =
  | { name: 'idle' }
  | { name: 'captcha'; syncId: string; captchaImage: string; accountMasked: string }
  | { name: 'done'; result: SyncResultData }
  | { name: 'error'; code: string; message: string; retryable: boolean }

const PROFILE_FIELD_LABELS: Record<string, string> = {
  deptId: '系所',
  entryYear: '入學年度',
  program: '學制',
}

function toErrorStage(error: unknown): Stage {
  if (error instanceof ProgressApiError) {
    return { name: 'error', code: error.code, message: error.message, retryable: error.retryable }
  }
  return { name: 'error', code: 'INTERNAL', message: '發生未預期的錯誤，請稍後再試。', retryable: true }
}

function secondsLeft(deadline: number): number {
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })
}

export interface SyncDialogProps {
  /** 關閉（X／Esc／取消／完成）；captcha 階段會先呼叫 DELETE 取消這次同步。 */
  onClose: () => void
  /** 同步成功時呼叫，讓父層重新載入進度。 */
  onSynced?: (result: SyncResultData) => void
  /** 從「更換學號」進入時直接顯示學號欄位，而不是已綁定摘要。 */
  startWithAccountEntry?: boolean
}

/**
 * 「同步教務資料」三步驟對話框：idle → captcha → done／error。
 * 學號綁在後端 Google 身分（users.ais_account）：首次同步輸入學號＋密碼，成功後綁定；
 * 之後只需輸入密碼與驗證碼。密碼不保存、不落庫，登入後由後端立刻丟棄。
 */
export function SyncDialog({ onClose, onSynced, startWithAccountEntry = false }: SyncDialogProps) {
  const [stage, setStage] = useState<Stage>({ name: 'idle' })
  const [expiresAt, setExpiresAt] = useState<number | null>(null)
  const [remaining, setRemaining] = useState(0)
  const [captcha, setCaptcha] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const [profileLoaded, setProfileLoaded] = useState(false)
  const [profileError, setProfileError] = useState(false)
  const [boundMasked, setBoundMasked] = useState<string | null>(null)
  const [editingAccount, setEditingAccount] = useState(false)
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [accountError, setAccountError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)

  const captchaInputRef = useRef<HTMLInputElement>(null)

  const close = useCallback(() => {
    if (stage.name === 'captcha') {
      // 取消遠端的同步工作；失敗也不擋關閉。
      void cancelAisSync(stage.syncId).catch(() => undefined)
    }
    onClose()
  }, [stage, onClose])

  // 進入對話框時查詢已綁定的學號（GET /api/me/profile）。
  useEffect(() => {
    let active = true
    getProfile()
      .then((profile) => {
        if (!active) return
        setBoundMasked(profile.studentIdMasked ?? null)
        if (startWithAccountEntry && profile.studentIdMasked) setEditingAccount(true)
        setProfileLoaded(true)
      })
      .catch((error: unknown) => {
        if (!active) return
        setBoundMasked(null)
        setProfileError(true)
        setProfileLoaded(true)
        // 同步會寫入資料庫；尚未登入時直接要求 Google 登入，不要讓使用者填完才失敗。
        if (error instanceof ProgressApiError && error.code === 'AUTH_REQUIRED') {
          setStage({
            name: 'error',
            code: 'AUTH_REQUIRED',
            message: '請先用 Google 登入，才能同步並把成績儲存到你的帳號。',
            retryable: false,
          })
        }
      })
    return () => {
      active = false
    }
  }, [startWithAccountEntry])

  const start = useCallback(async () => {
    const needsAccount = boundMasked === null || editingAccount
    const trimmedAccount = account.trim().toUpperCase()
    let invalid = false
    if (needsAccount && !ACCOUNT_PATTERN.test(trimmedAccount)) {
      setAccountError('請輸入 4–32 碼英數字的學號。')
      invalid = true
    } else {
      setAccountError(null)
    }
    if (password.length === 0) {
      setPasswordError('請輸入 AIS 密碼。')
      invalid = true
    } else {
      setPasswordError(null)
    }
    if (invalid) return

    setPending(true)
    setFieldError(null)
    try {
      const data = await startAisSync(
        needsAccount ? { account: trimmedAccount, password } : { password },
      )
      const deadline = Date.parse(data.expiresAt)
      setExpiresAt(Number.isNaN(deadline) ? null : deadline)
      setRemaining(Number.isNaN(deadline) ? 0 : secondsLeft(deadline))
      setCaptcha('')
      setStage({
        name: 'captcha',
        syncId: data.syncId,
        captchaImage: data.captchaImage,
        accountMasked: data.accountMasked,
      })
    } catch (error) {
      setExpiresAt(null)
      setStage(toErrorStage(error))
    } finally {
      setPending(false)
    }
  }, [account, boundMasked, editingAccount, password])

  const submit = useCallback(
    async (event?: FormEvent) => {
      event?.preventDefault()
      if (stage.name !== 'captcha') return
      const value = captcha.trim()
      if (!CAPTCHA_PATTERN.test(value)) {
        setFieldError('請輸入四碼英數字驗證碼（大小寫不拘）。')
        return
      }
      setFieldError(null)
      setPending(true)
      try {
        const result = await submitAisCaptcha(stage.syncId, value)
        setPassword('')
        setStage({ name: 'done', result })
        setExpiresAt(null)
        onSynced?.(result)
      } catch (error) {
        setExpiresAt(null)
        setStage(toErrorStage(error))
      } finally {
        setPending(false)
      }
    },
    [stage, captcha, onSynced],
  )

  // 倒數：到 expiresAt 就切到 error（SYNC_EXPIRED），captcha 輸入框同時消失。
  useEffect(() => {
    if (stage.name !== 'captcha' || expiresAt === null) return
    const tick = () => {
      const left = secondsLeft(expiresAt)
      setRemaining(left)
      if (left <= 0) {
        setStage({
          name: 'error',
          code: 'SYNC_EXPIRED',
          message: '驗證碼已逾時，請重新開始同步。',
          retryable: true,
        })
      }
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
    // 只在 captcha 階段與到期時間變動時重設計時器。
  }, [stage.name, expiresAt])

  // 進入 captcha 後把焦點移到驗證碼輸入框；其餘焦點管理交給 Radix Dialog。
  useEffect(() => {
    if (stage.name === 'captcha') captchaInputRef.current?.focus()
  }, [stage.name])

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent aria-modal="true">
        <DialogHeader>
          <DialogTitle>同步教務資料</DialogTitle>
          <DialogDescription>
            首次同步需輸入學號與密碼；綁定後只需輸入密碼與驗證碼。
          </DialogDescription>
        </DialogHeader>

        {stage.name === 'idle' ? (
          <div className="space-y-4">
            <p className="text-body text-muted-foreground">
              系統會用你的 AIS 學號登入教務系統，你只需要再輸入畫面上的驗證碼。同步不會清空既有資料；
              失敗時前次快照仍然可用。
            </p>

            {!profileLoaded ? (
              <>
                <p className="text-body text-muted-foreground" role="status">
                  載入已綁定學號…
                </p>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={close}>
                    取消
                  </Button>
                </DialogFooter>
              </>
            ) : (
              <>
                {profileError ? (
                  <p className="text-caption text-warning-foreground" role="status">
                    無法取得已綁定學號，請直接輸入學號。
                  </p>
                ) : null}

                {boundMasked !== null && !editingAccount ? (
                  <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2">
                    <p className="text-body">
                      已綁定學號：<strong>{boundMasked}</strong>
                    </p>
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto p-0"
                      onClick={() => {
                        setEditingAccount(true)
                        setAccount('')
                        setAccountError(null)
                      }}
                    >
                      更換學號
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="sync-account">學號</Label>
                    <Input
                      id="sync-account"
                      name="account"
                      type="text"
                      inputMode="text"
                      autoComplete="username"
                      spellCheck={false}
                      maxLength={32}
                      value={account}
                      aria-invalid={accountError !== null}
                      aria-describedby={accountError ? 'sync-account-error' : undefined}
                      onChange={(event) => {
                        setAccount(event.target.value)
                        if (accountError) setAccountError(null)
                      }}
                    />
                    {accountError ? (
                      <p className="text-caption text-destructive" id="sync-account-error" role="alert">
                        {accountError}
                      </p>
                    ) : boundMasked !== null ? (
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto self-start p-0 text-caption text-muted-foreground"
                        onClick={() => {
                          setEditingAccount(false)
                          setAccount('')
                          setAccountError(null)
                        }}
                      >
                        改用已綁定的學號
                      </Button>
                    ) : (
                      <p className="text-caption text-muted-foreground">
                        首次同步成功後會把學號綁定到你的 Google 帳號，之後只要輸入密碼與驗證碼。
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="sync-password">AIS 密碼</Label>
                  <Input
                    id="sync-password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    aria-invalid={passwordError !== null}
                    aria-describedby={passwordError ? 'sync-password-error' : undefined}
                    onChange={(event) => {
                      setPassword(event.target.value)
                      if (passwordError) setPasswordError(null)
                    }}
                  />
                  {passwordError ? (
                    <p className="text-caption text-destructive" id="sync-password-error" role="alert">
                      {passwordError}
                    </p>
                  ) : null}
                  <p className="text-caption text-muted-foreground">
                    密碼只用於這次登入，不會儲存在伺服器或資料庫。
                  </p>
                </div>

                <DialogFooter>
                  <Button type="button" onClick={start} disabled={pending}>
                    {pending ? '正在連線 AIS…' : '開始同步'}
                  </Button>
                  <Button type="button" variant="outline" onClick={close}>
                    取消
                  </Button>
                </DialogFooter>
              </>
            )}
          </div>
        ) : null}

        {stage.name === 'captcha' ? (
          <div className="space-y-4">
            <p className="text-body">
              登入學號：<strong>{stage.accountMasked}</strong>
            </p>
            <img
              className="mx-auto rounded-lg border bg-muted/40 p-2"
              src={stage.captchaImage}
              alt="AIS 驗證碼"
              width={160}
              height={52}
            />
            <form className="space-y-3" onSubmit={submit} noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="sync-captcha">驗證碼</Label>
                <Input
                  id="sync-captcha"
                  ref={captchaInputRef}
                  name="captcha"
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={4}
                  value={captcha}
                  aria-invalid={fieldError !== null}
                  aria-describedby={fieldError ? 'sync-captcha-error' : undefined}
                  onChange={(event) => {
                    setCaptcha(event.target.value)
                    if (fieldError) setFieldError(null)
                  }}
                />
                {fieldError ? (
                  <p className="text-caption text-destructive" id="sync-captcha-error" role="alert">
                    {fieldError}
                  </p>
                ) : null}
              </div>
              <p className="text-caption text-muted-foreground" aria-live="polite">
                剩餘 {remaining} 秒
              </p>
              <DialogFooter>
                <Button type="submit" disabled={pending}>
                  {pending ? '同步中…' : '確認'}
                </Button>
                <Button type="button" variant="outline" onClick={close}>
                  取消
                </Button>
              </DialogFooter>
            </form>
          </div>
        ) : null}

        {stage.name === 'done' ? (
          <div className="space-y-4">
            <H4 as="h3">同步完成</H4>
            <p className="text-body text-muted-foreground">資料時間：{formatTime(stage.result.dataSyncedAt)}</p>
            <dl className="grid grid-cols-5 gap-2 text-center text-caption">
              {[
                { label: '總計', value: stage.result.counts.total },
                { label: '通過', value: stage.result.counts.passed },
                { label: '未通過', value: stage.result.counts.failed },
                { label: '修課中', value: stage.result.counts.inProgress },
                { label: '未確認', value: stage.result.counts.unknown },
              ].map((entry) => (
                <div key={entry.label} className="rounded-lg bg-muted/50 p-2">
                  <dt className="text-overline text-muted-foreground">{entry.label}</dt>
                  <dd className="numeric mt-0.5 font-semibold">{entry.value}</dd>
                </div>
              ))}
            </dl>

            <p className="text-body">未對應課程 {stage.result.unmatched.length} 筆</p>
            {stage.result.unmatched.length > 0 ? (
              <ul className="space-y-1 rounded-lg border p-3 text-caption">
                {stage.result.unmatched.map((course) => (
                  <li key={course.courseCode}>
                    {course.courseCode} {course.courseName}
                  </li>
                ))}
              </ul>
            ) : null}

            {stage.result.profile.missing.length > 0 ? (
              <div className="space-y-2">
                <p className="text-caption text-muted-foreground">
                  還缺個人資料：
                  {stage.result.profile.missing
                    .map((field) => PROFILE_FIELD_LABELS[field] ?? field)
                    .join('、')}
                  ，補齊後才能套用規則。
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    window.dispatchEvent(new Event('unidays:open-account-settings'))
                    close()
                  }}
                >
                  前往帳戶設定
                </Button>
              </div>
            ) : null}

            {stage.result.warnings.length > 0 ? (
              <ul className="space-y-1 rounded-lg border border-warning/40 bg-warning/5 p-3 text-caption">
                {stage.result.warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            ) : null}

            <DialogFooter>
              <Button type="button" onClick={close}>
                完成
              </Button>
            </DialogFooter>
          </div>
        ) : null}

        {stage.name === 'error' ? (
          <div className="space-y-4">
            <Alert tone="danger" title={stage.code === 'AUTH_REQUIRED' ? '請先用 Google 登入' : stage.code}>
              {stage.message}
            </Alert>
            <p className="text-caption text-muted-foreground">前次快照仍可用，進度與資料時間不會被清空。</p>
            <DialogFooter>
              {stage.code === 'AUTH_REQUIRED' ? (
                <>
                  <Button asChild>
                    <a href="/auth/google/start">用 Google 登入</a>
                  </Button>
                  <Button type="button" variant="outline" onClick={close}>
                    關閉
                  </Button>
                </>
              ) : (
                <>
                  {stage.retryable ? (
                    <Button type="button" onClick={start} disabled={pending}>
                      {pending ? '正在連線 AIS…' : '再試一次'}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      setStage({ name: 'idle' })
                      setFieldError(null)
                    }}
                  >
                    返回修改
                  </Button>
                  {!stage.retryable ? (
                    <Button type="button" variant="outline" onClick={close}>
                      關閉
                    </Button>
                  ) : null}
                </>
              )}
            </DialogFooter>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
