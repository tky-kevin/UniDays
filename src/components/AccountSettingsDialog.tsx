import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { ImagePlus, ShieldCheck, Trash2, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { ProgressApiError } from '@/data/mockProgress'
import {
  deleteAvatar,
  getDepartments,
  getProfile,
  updateProfile,
  uploadAvatar,
} from '@/api/profile'
import type { Department, ProfileData, ProfilePatch, Program } from '@/api/profile'
import { Alert } from '@/components/Alert'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Caption, H4, Muted, Paragraph, Small } from '@/components/ui/typography'
import { AvatarCropDialog } from './avatar/AvatarCropDialog'
import { readFileAsDataUrl, validateAvatarFile } from './avatar/cropImage'
import type { CropPixels } from './avatar/cropImage'

const NO_DEPARTMENT = '__none__'

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ProgressApiError) return error.message
  if (error instanceof Error && error.message) return error.message
  return fallback
}

function validateEntryYear(value: string): string | null {
  const trimmed = value.trim()
  if (!/^\d{3}$/.test(trimmed)) return '入學年度需為三位數民國年（100–130），例如 113。'
  const year = Number(trimmed)
  if (year < 100 || year > 130) return '入學年度需介於 100 到 130 之間。'
  return null
}

export interface AccountSettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 使用者要求更換／綁定 AIS 學號；由父層關閉本對話框並開啟 SyncDialog。 */
  onChangeAccount: () => void
  /** 頭像或顯示名稱變更後通知父層更新選單上的資訊。 */
  onProfileChanged?: (profile: ProfileData) => void
  /** 測試可注入裁切實作，避免 jsdom 沒有 canvas。 */
  cropFn?: (imageSrc: string, crop: CropPixels, outputSize?: number) => Promise<string>
}

export function AccountSettingsDialog({
  open,
  onOpenChange,
  onChangeAccount,
  onProfileChanged,
  cropFn,
}: AccountSettingsDialogProps) {
  const ids = useId()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error' | 'unauthenticated'>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [profile, setProfile] = useState<ProfileData | null>(null)
  const [departments, setDepartments] = useState<Department[]>([])

  const [displayName, setDisplayName] = useState('')
  const [deptId, setDeptId] = useState('')
  const [entryYear, setEntryYear] = useState('')
  const [program, setProgram] = useState<Program>('day')
  const [fieldErrors, setFieldErrors] = useState<{ displayName?: string; entryYear?: string }>({})
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [formMessage, setFormMessage] = useState<string | null>(null)

  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [removingAvatar, setRemovingAvatar] = useState(false)
  const [cropSrc, setCropSrc] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let active = true
    setLoadState('loading')
    setLoadError(null)
    setFormError(null)
    setFormMessage(null)
    setAvatarError(null)
    Promise.all([getProfile(), getDepartments()])
      .then(([loadedProfile, departmentResponse]) => {
        if (!active) return
        setProfile(loadedProfile)
        setDepartments(Array.isArray(departmentResponse.departments) ? departmentResponse.departments : [])
        setDisplayName(loadedProfile.displayName ?? '')
        setDeptId(loadedProfile.deptId ?? '')
        setEntryYear(loadedProfile.entryYear ? String(loadedProfile.entryYear) : '')
        setProgram(loadedProfile.program ?? 'day')
        setFieldErrors({})
        setLoadState('ready')
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ProgressApiError && error.code === 'AUTH_REQUIRED') {
          setLoadState('unauthenticated')
          return
        }
        setLoadError(errorMessage(error, '無法載入帳戶資料，請稍後再試。'))
        setLoadState('error')
      })
    return () => {
      active = false
    }
  }, [open, reloadKey])

  const avatarInitial = useMemo(() => {
    const source = profile?.displayName?.trim() || profile?.email?.trim() || '學'
    return source.slice(0, 1).toUpperCase()
  }, [profile?.displayName, profile?.email])

  const departmentKnown = departments.some((department) => department.deptId === deptId)

  async function saveProfile() {
    if (!profile || saving) return
    const trimmedName = displayName.trim()
    const nextErrors: { displayName?: string; entryYear?: string } = {}
    if (trimmedName.length > 50) nextErrors.displayName = '顯示名稱最多 50 個字。'
    const trimmedYear = entryYear.trim()
    const yearError = trimmedYear === '' ? null : validateEntryYear(trimmedYear)
    if (yearError) nextErrors.entryYear = yearError
    setFieldErrors(nextErrors)
    setFormError(null)
    setFormMessage(null)
    if (nextErrors.displayName || nextErrors.entryYear) return

    const patch: ProfilePatch = {
      displayName: trimmedName === '' ? null : trimmedName,
      program,
    }
    if (deptId.trim() !== '') patch.deptId = deptId.trim()
    if (trimmedYear !== '') patch.entryYear = Number(trimmedYear)

    setSaving(true)
    try {
      const updated = await updateProfile(patch)
      setProfile(updated)
      setDisplayName(updated.displayName ?? '')
      setDeptId(updated.deptId ?? '')
      setEntryYear(updated.entryYear ? String(updated.entryYear) : '')
      setProgram(updated.program ?? 'day')
      setFormMessage('已儲存帳戶設定。')
      toast.success('帳戶設定已儲存。')
      onProfileChanged?.(updated)
    } catch (error) {
      setFormError(errorMessage(error, '儲存失敗，請稍後再試。'))
    } finally {
      setSaving(false)
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    setAvatarError(null)
    if (!file) return
    const validationError = validateAvatarFile(file)
    if (validationError) {
      setAvatarError(validationError)
      return
    }
    try {
      const dataUrl = await readFileAsDataUrl(file)
      setCropSrc(dataUrl)
    } catch (error) {
      setAvatarError(errorMessage(error, '無法讀取圖片檔案。'))
    }
  }

  async function handleCropConfirm(dataUrl: string) {
    const response = await uploadAvatar(dataUrl)
    setProfile((current) => (current ? { ...current, avatarUrl: response.avatarUrl } : current))
    setCropSrc(null)
    setAvatarError(null)
    toast.success('頭像已更新。')
    if (profile) onProfileChanged?.({ ...profile, avatarUrl: response.avatarUrl })
  }

  async function handleRemoveAvatar() {
    if (removingAvatar) return
    setRemovingAvatar(true)
    setAvatarError(null)
    try {
      await deleteAvatar()
      setProfile((current) => (current ? { ...current, avatarUrl: null } : current))
      toast.success('已移除頭像。')
      if (profile) onProfileChanged?.({ ...profile, avatarUrl: null })
    } catch (error) {
      setAvatarError(errorMessage(error, '移除頭像失敗，請稍後再試。'))
    } finally {
      setRemovingAvatar(false)
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !cropSrc && onOpenChange(next)}>
        <DialogContent size="xl" className="max-h-[90svh]">
          <DialogHeader>
            <DialogTitle>帳戶設定</DialogTitle>
            <DialogDescription>
              管理頭像、顯示名稱與學籍資料；AIS 學號需通過驗證後才會更新綁定。
            </DialogDescription>
          </DialogHeader>

          {loadState === 'loading' ? (
            <div className="flex items-center justify-center gap-2 py-10 text-body text-muted-foreground" role="status">
              <Spinner />
              載入帳戶資料…
            </div>
          ) : null}

          {loadState === 'error' ? (
            <div className="space-y-3">
              <Alert tone="danger" title="無法載入帳戶資料">
                {loadError}
              </Alert>
              <Button type="button" variant="outline" onClick={() => setReloadKey((key) => key + 1)}>
                再試一次
              </Button>
            </div>
          ) : null}

          {loadState === 'unauthenticated' ? (
            <div className="space-y-3 rounded-xl border border-dashed p-4">
              <p className="text-body font-medium">請先用 Google 登入</p>
              <p className="text-caption text-muted-foreground">
                頭像、顯示名稱與學籍設定需要登入後才能儲存到資料庫。
              </p>
              <Button asChild>
                <a href="/auth/google/start">用 Google 登入</a>
              </Button>
            </div>
          ) : null}

          {loadState === 'ready' && profile ? (
            <div className="grid gap-4 sm:gap-5 lg:grid-cols-2 lg:items-start">
              <section className="surface-inset space-y-3 rounded-xl p-4 lg:p-5" aria-labelledby={`${ids}-avatar`}>
                <div>
                  <H4 as="h3" id={`${ids}-avatar`}>
                    頭像
                  </H4>
                  <Muted>選好照片後可調整位置與縮放，裁成 256×256 才會上傳；不設定時顯示名稱首字。</Muted>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <Avatar className="size-20">
                    {profile.avatarUrl ? <AvatarImage src={profile.avatarUrl} alt="目前頭像" /> : null}
                    <AvatarFallback className="bg-primary/10 text-h2 font-semibold text-primary">
                      {avatarInitial || <UserRound className="size-7" />}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <ImagePlus />
                      {profile.avatarUrl ? '更換照片' : '上傳照片'}
                    </Button>
                    {profile.avatarUrl ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={removingAvatar}
                        onClick={() => void handleRemoveAvatar()}
                      >
                        <Trash2 />
                        {removingAvatar ? '移除中…' : '移除頭像'}
                      </Button>
                    ) : null}
                  </div>
                  <Input
                    ref={fileInputRef}
                    id={`${ids}-avatar-file`}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="上傳頭像檔案"
                    className="sr-only"
                    onChange={(event) => void handleFileChange(event)}
                  />
                </div>
                {avatarError ? (
                  <Caption className="text-destructive" role="alert">
                    {avatarError}
                  </Caption>
                ) : null}
              </section>

              <section className="surface-inset space-y-3 rounded-xl p-4 lg:p-5" aria-labelledby={`${ids}-profile`}>
                <div>
                  <H4 as="h3" id={`${ids}-profile`}>
                    顯示名稱與學籍
                  </H4>
                  <Muted>顯示名稱留空時會改用 Google 帳號名稱；系所與入學年度會影響畢業規則比對。</Muted>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="grid gap-1.5 sm:col-span-2">
                    <Label htmlFor={`${ids}-display-name`}>顯示名稱</Label>
                    <Input
                      id={`${ids}-display-name`}
                      name="displayName"
                      type="text"
                      maxLength={50}
                      placeholder="例如：小海"
                      value={displayName}
                      aria-invalid={fieldErrors.displayName ? true : undefined}
                      onChange={(event) => {
                        setDisplayName(event.target.value)
                        if (fieldErrors.displayName) setFieldErrors((current) => ({ ...current, displayName: undefined }))
                      }}
                    />
                    {fieldErrors.displayName ? (
                      <Caption className="text-destructive" role="alert">
                        {fieldErrors.displayName}
                      </Caption>
                    ) : (
                      <Caption>{displayName.trim().length}／50 字</Caption>
                    )}
                  </div>

                  <div className="grid gap-1.5">
                    <Label htmlFor={`${ids}-dept`}>系所</Label>
                    <Select
                      value={deptId === '' ? NO_DEPARTMENT : deptId}
                      onValueChange={(value) => setDeptId(value === NO_DEPARTMENT ? '' : value)}
                    >
                      <SelectTrigger id={`${ids}-dept`} className="w-full">
                        <SelectValue placeholder="選擇系所" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_DEPARTMENT}>尚未選擇</SelectItem>
                        {!deptId || departmentKnown ? null : (
                          <SelectItem value={deptId}>{deptId}（目前設定）</SelectItem>
                        )}
                        {departments.map((department) => (
                          <SelectItem key={department.deptId} value={department.deptId}>
                            {department.name}（{department.deptId}）
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {departments.length === 0 ? (
                      <Caption>目前沒有可選的系所資料。</Caption>
                    ) : null}
                  </div>

                  <div className="grid gap-1.5">
                    <Label htmlFor={`${ids}-entry-year`}>入學年度（民國年）</Label>
                    <Input
                      id={`${ids}-entry-year`}
                      name="entryYear"
                      type="text"
                      inputMode="numeric"
                      maxLength={3}
                      placeholder="113"
                      value={entryYear}
                      aria-invalid={fieldErrors.entryYear ? true : undefined}
                      onChange={(event) => {
                        setEntryYear(event.target.value)
                        if (fieldErrors.entryYear) setFieldErrors((current) => ({ ...current, entryYear: undefined }))
                      }}
                    />
                    {fieldErrors.entryYear ? (
                      <Caption className="text-destructive" role="alert">
                        {fieldErrors.entryYear}
                      </Caption>
                    ) : (
                      <Caption>三位數民國年，例如 113。</Caption>
                    )}
                  </div>

                  <div className="grid gap-1.5">
                    <Label htmlFor={`${ids}-program`}>學制</Label>
                    <Select value={program} onValueChange={(value) => setProgram(value as Program)}>
                      <SelectTrigger id={`${ids}-program`} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="day">日間部</SelectItem>
                        <SelectItem value="night">夜間部</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {formError ? (
                  <Alert tone="danger" title="無法儲存">
                    {formError}
                  </Alert>
                ) : null}
                {formMessage ? (
                  <Alert tone="info" title="已儲存">
                    {formMessage}
                  </Alert>
                ) : null}

                <div className="flex flex-wrap items-center gap-3">
                  <Button type="button" disabled={saving} onClick={() => void saveProfile()}>
                    {saving ? '儲存中…' : '儲存設定'}
                  </Button>
                </div>
              </section>

              <section className="surface-inset space-y-2 rounded-xl p-4 lg:p-5" aria-labelledby={`${ids}-google`}>
                <H4 as="h3" id={`${ids}-google`}>
                  Google 帳號
                </H4>
                <Paragraph className="break-all text-muted-foreground">
                  {profile.email ?? '（此帳號沒有 Email）'}
                </Paragraph>
                <Small className="text-muted-foreground">登入身分不可在此變更；Email 僅供顯示。</Small>
              </section>

              <section className="surface-inset space-y-2 rounded-xl p-4 lg:p-5" aria-labelledby={`${ids}-ais`}>
                <H4 as="h3" id={`${ids}-ais`}>
                  已綁定學號
                </H4>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="numeric text-h4">
                    {profile.studentIdMasked ? (
                      profile.studentIdMasked
                    ) : (
                      <span className="text-muted-foreground">尚未綁定</span>
                    )}
                  </p>
                  <Button type="button" variant="outline" onClick={onChangeAccount}>
                    <ShieldCheck />
                    {profile.studentIdMasked ? '更換學號' : '綁定學號'}
                  </Button>
                </div>
                <Small className="text-muted-foreground">
                  學號只會在 AIS 驗證成功後更新綁定；AIS 密碼只用於該次登入，不會儲存或記錄。
                </Small>
              </section>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {cropSrc ? (
        <AvatarCropDialog
          open
          imageSrc={cropSrc}
          cropFn={cropFn}
          onCancel={() => setCropSrc(null)}
          onConfirm={handleCropConfirm}
        />
      ) : null}
    </>
  )
}
