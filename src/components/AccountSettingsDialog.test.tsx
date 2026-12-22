// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ProfileData } from '@/api/profile'
import { AccountSettingsDialog } from './AccountSettingsDialog'

const api = vi.hoisted(() => ({
  getProfile: vi.fn(),
  getDepartments: vi.fn(),
  updateProfile: vi.fn(),
  uploadAvatar: vi.fn(),
  deleteAvatar: vi.fn(),
}))

vi.mock('@/api/profile', () => api)
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('react-easy-crop', () => ({ default: () => null }))

const PROFILE: ProfileData = {
  email: 'dev-student@example.edu',
  displayName: '小海',
  avatarUrl: null,
  deptId: 'cse',
  entryYear: 113,
  program: 'day',
  studentIdMasked: 'B12****78',
}

const DEPARTMENTS = [
  { deptId: 'cse', name: '資訊工程學系', college: '工學院' },
  { deptId: 'mmd', name: '商船學系', college: null },
]

beforeEach(() => {
  api.getProfile.mockReset().mockResolvedValue(PROFILE)
  api.getDepartments.mockReset().mockResolvedValue({ departments: DEPARTMENTS })
  api.updateProfile.mockReset().mockResolvedValue(PROFILE)
  api.uploadAvatar.mockReset().mockResolvedValue({ avatarUrl: '/api/me/avatar?v=123' })
  api.deleteAvatar.mockReset().mockResolvedValue(undefined)
})

afterEach(() => {
  vi.clearAllMocks()
})

function setup(options: { profile?: ProfileData; cropFn?: () => Promise<string> } = {}) {
  if (options.profile) api.getProfile.mockResolvedValue(options.profile)
  const onOpenChange = vi.fn()
  const onChangeAccount = vi.fn()
  const onProfileChanged = vi.fn()
  render(
    <AccountSettingsDialog
      open
      onOpenChange={onOpenChange}
      onChangeAccount={onChangeAccount}
      onProfileChanged={onProfileChanged}
      cropFn={options.cropFn}
    />,
  )
  return { onOpenChange, onChangeAccount, onProfileChanged }
}

describe('AccountSettingsDialog', () => {
  it('載入後顯示 Google email、遮蔽學號與學籍，並可要求更換學號', async () => {
    const user = userEvent.setup()
    const { onChangeAccount } = setup()

    expect(await screen.findByText('dev-student@example.edu')).toBeVisible()
    expect(screen.getByText('B12****78')).toBeVisible()
    expect(screen.getByLabelText('顯示名稱')).toHaveValue('小海')
    expect(screen.getByLabelText('系所')).toHaveTextContent('資訊工程學系（cse）')
    expect(screen.getByLabelText('入學年度（民國年）')).toHaveValue('113')
    expect(screen.getByLabelText('學制')).toHaveTextContent('日間部')

    await user.click(screen.getByRole('button', { name: /更換學號/ }))
    expect(onChangeAccount).toHaveBeenCalledOnce()
  })

  it('儲存顯示名稱與學籍變更，呼叫 PATCH 並通知父層', async () => {
    const user = userEvent.setup()
    const updated = { ...PROFILE, displayName: '新名字', deptId: 'mmd', program: 'night' as const }
    api.updateProfile.mockResolvedValue(updated)
    const { onProfileChanged, onOpenChange } = setup()

    const nameInput = await screen.findByLabelText('顯示名稱')
    await user.clear(nameInput)
    await user.type(nameInput, '  新名字  ')
    await user.click(screen.getByLabelText('系所'))
    await user.click(await screen.findByRole('option', { name: '商船學系（mmd）' }))
    await user.click(screen.getByLabelText('學制'))
    await user.click(await screen.findByRole('option', { name: '夜間部' }))
    await user.click(screen.getByRole('button', { name: '儲存設定' }))

    await waitFor(() =>
      expect(api.updateProfile).toHaveBeenCalledWith({
        displayName: '新名字',
        program: 'night',
        deptId: 'mmd',
        entryYear: 113,
      }),
    )
    expect(onProfileChanged).toHaveBeenCalledWith(updated)
    expect(await screen.findByText('已儲存帳戶設定。')).toBeVisible()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('入學年度格式錯誤時顯示欄位錯誤且不送出', async () => {
    const user = userEvent.setup()
    setup()
    const yearInput = await screen.findByLabelText('入學年度（民國年）')
    await user.clear(yearInput)
    await user.type(yearInput, '99')
    await user.click(screen.getByRole('button', { name: '儲存設定' }))
    expect(await screen.findByText(/入學年度需為三位數民國年/)).toBeVisible()
    expect(api.updateProfile).not.toHaveBeenCalled()
  })

  it('選檔後先開裁切對話框，套用才上傳頭像', async () => {
    const user = userEvent.setup()
    const cropFn = vi.fn().mockResolvedValue('data:image/jpeg;base64,CROPPED')
    const { onProfileChanged } = setup({ cropFn })

    const input = await screen.findByLabelText('上傳頭像檔案')
    const photo = new File(['png-bytes'], 'avatar.png', { type: 'image/png' })
    await user.upload(input, photo)

    expect(await screen.findByRole('dialog', { name: '裁切頭像' })).toBeVisible()
    expect(api.uploadAvatar).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '套用頭像' }))
    await waitFor(() => expect(cropFn).toHaveBeenCalledOnce())
    expect(cropFn.mock.calls[0]?.[0]).toMatch(/^data:image\/png;base64,/)
    expect(cropFn.mock.calls[0]?.[2]).toBe(256)
    expect(api.uploadAvatar).toHaveBeenCalledWith('data:image/jpeg;base64,CROPPED')
    await waitFor(() =>
      expect(onProfileChanged).toHaveBeenCalledWith({ ...PROFILE, avatarUrl: '/api/me/avatar?v=123' }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '裁切頭像' })).toBeNull())
  })

  it('不支援的檔案不開裁切且顯示錯誤', async () => {
    const user = userEvent.setup({ applyAccept: false })
    setup()
    const input = await screen.findByLabelText('上傳頭像檔案')
    await user.upload(input, new File(['GIF89a'], 'anim.gif', { type: 'image/gif' }))
    expect(await screen.findByText(/不支援 GIF/)).toBeVisible()
    expect(screen.queryByRole('dialog', { name: '裁切頭像' })).toBeNull()
    expect(api.uploadAvatar).not.toHaveBeenCalled()
  })

  it('可移除已設定的頭像', async () => {
    const user = userEvent.setup()
    const { onProfileChanged } = setup({
      profile: { ...PROFILE, avatarUrl: '/api/me/avatar?v=100' },
    })
    await user.click(await screen.findByRole('button', { name: /移除頭像/ }))
    await waitFor(() => expect(api.deleteAvatar).toHaveBeenCalledOnce())
    expect(onProfileChanged).toHaveBeenCalledWith({ ...PROFILE, avatarUrl: null })
  })
})
