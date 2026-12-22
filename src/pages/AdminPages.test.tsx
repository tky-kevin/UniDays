// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminHomePage from './AdminHomePage'
import AdminUsersPage from './AdminUsersPage'
import { problemTitle } from './adminShared'
import { ProgressApiError } from '../data/mockProgress'
import type { AdminManagedRule, AdminManagedUser } from '../api/adminManage'

const navigate = vi.fn()
vi.mock('wouter', () => ({ useLocation: () => ['/admin', navigate] }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const managedRule: AdminManagedRule = {
  id: 'cse-113-day',
  name: '資訊工程學系 113 入學 日間學士班',
  school: '國立臺灣海洋大學',
  totalCredits: 135,
  passingScore: 60,
  categoryCount: 3,
  checklistCount: 4,
  status: 'published',
  visibility: 'public',
  ownerId: null,
  ownerEmail: null,
  isOfficial: true,
  isCopy: false,
  baseRuleId: null,
  baseRuleName: null,
  contentHash: 'sha256:x',
  testCaseCount: 2,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  publishedAt: '2026-01-01T00:00:00Z',
  canEdit: false,
  canPublish: false,
  canDelete: true,
  canCopy: true,
}

const studentRule: AdminManagedRule = {
  ...managedRule,
  id: 'usr-1',
  name: '學生公開規則',
  status: 'draft',
  visibility: 'public',
  ownerId: 'u1',
  ownerEmail: 'student@example.edu',
  isOfficial: false,
  baseRuleId: 'cse-113-day',
  baseRuleName: managedRule.name,
  canEdit: false,
  canPublish: false,
  canDelete: true,
  canCopy: true,
}

const user: AdminManagedUser = {
  userId: 'u1',
  email: 'student@example.edu',
  role: 'student',
  googleSub: 'google-u1',
  createdAt: '2026-01-01T00:00:00Z',
  lastLoginAt: null,
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('AdminHomePage', () => {
  it('列出官方與學生規則，可搜尋、篩選、建立副本與刪除', async () => {
    const api = {
      listManagedRules: vi.fn(async () => ({ items: [managedRule, studentRule] })),
      copyManagedRule: vi.fn(async () => ({ rule: { ...studentRule, id: 'rule-copy', name: '學生公開規則（副本）' } })),
      deleteManagedRule: vi.fn(async () => ({ deleted: true, id: 'usr-1' })),
    }
    const userEventSetup = userEvent.setup()
    render(<AdminHomePage api={api as never} />)

    expect(await screen.findByText('資訊工程學系 113 入學 日間學士班')).toBeInTheDocument()
    expect(screen.getByText('學生公開規則')).toBeInTheDocument()
    expect(screen.getByText(/共 2 份；顯示 2 份/)).toBeInTheDocument()

    await userEventSetup.type(screen.getByLabelText('搜尋規則'), '學生公開')
    expect(screen.getByText(/共 2 份；顯示 1 份/)).toBeInTheDocument()
    expect(screen.queryByText('資訊工程學系 113 入學 日間學士班')).not.toBeInTheDocument()

    await userEventSetup.click(screen.getByRole('button', { name: '建立 學生公開規則 副本' }))
    await waitFor(() => expect(api.copyManagedRule).toHaveBeenCalledWith('usr-1'))
    expect(navigate).toHaveBeenCalledWith('/admin/rules?id=rule-copy')

    await userEventSetup.click(screen.getByRole('button', { name: '刪除 學生公開規則' }))
    await waitFor(() => expect(api.deleteManagedRule).toHaveBeenCalledWith('usr-1'))
  })

  it('載入失敗時顯示錯誤與重試按鈕', async () => {
    const api = {
      listManagedRules: vi.fn(async () => {
        throw new Error('boom')
      }),
      copyManagedRule: vi.fn(),
      deleteManagedRule: vi.fn(),
    }
    render(<AdminHomePage api={api as never} />)
    expect(await screen.findByText('無法載入規則')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重新載入' })).toBeInTheDocument()
  })
})

describe('AdminUsersPage', () => {
  it('搜尋帳號並調整 admin 角色；sysadmin 列不可修改', async () => {
    const sysadmin: AdminManagedUser = {
      ...user,
      userId: 'u2',
      email: 'root@example.edu',
      role: 'sysadmin',
      googleSub: 'google-u2',
    }
    const api = {
      listAdminUsers: vi.fn(async () => ({ users: [user, sysadmin] })),
      setUserRole: vi.fn(async () => ({ userId: 'u1', email: user.email, role: 'admin', googleSub: user.googleSub })),
    }
    const userEventSetup = userEvent.setup()
    render(<AdminUsersPage api={api as never} />)
    expect(await screen.findByText('student@example.edu')).toBeInTheDocument()
    expect(screen.getByText('root@example.edu')).toBeInTheDocument()
    expect(screen.queryByLabelText('角色 root@example.edu')).not.toBeInTheDocument()

    await userEventSetup.type(screen.getByLabelText('搜尋帳號'), 'student')
    expect(screen.queryByText('root@example.edu')).not.toBeInTheDocument()
    expect(screen.getByText('student@example.edu')).toBeInTheDocument()

    await userEventSetup.click(screen.getByLabelText('角色 student@example.edu'))
    await userEventSetup.click(await screen.findByRole('option', { name: '管理員' }))
    await waitFor(() => expect(api.setUserRole).toHaveBeenCalledWith('u1', 'admin'))
  })

  it('非最高管理員顯示無權限', async () => {
    const api = {
      listAdminUsers: vi.fn(async () => {
        throw new ProgressApiError('AUTH_FORBIDDEN', '只允許最高管理員管理帳號。', null)
      }),
      setUserRole: vi.fn(),
    }
    render(<AdminUsersPage api={api as never} />)
    expect(await screen.findByText('沒有權限')).toBeInTheDocument()
    expect(screen.getByText('只有最高管理員可以指派管理員。')).toBeInTheDocument()
  })

  it('problemTitle 會區分規則驗證失敗（400/422）與一般操作失敗', () => {
    const badRule = new ProgressApiError('RULE_VALIDATION_FAILED', '規則格式錯誤', null)
    expect(problemTitle({ kind: 'problem', status: 400, code: badRule.code, message: badRule.message, details: [], requestId: null })).toBe(
      '規則內容未通過驗證',
    )
    expect(problemTitle({ kind: 'problem', status: 422, code: 'RULE_VALIDATION_FAILED', message: '', details: [], requestId: null })).toBe(
      '規則內容未通過驗證',
    )
    expect(problemTitle({ kind: 'problem', status: 400, code: 'REQUEST_INVALID', message: '', details: [], requestId: null })).toBe('操作失敗')
    expect(problemTitle({ kind: 'problem', status: 422, code: 'RULE_TEST_FAILED', message: '', details: [], requestId: null })).toBe(
      '測試案例未通過',
    )
  })
})
