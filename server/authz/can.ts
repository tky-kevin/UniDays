// 權限判斷：只保留學生、平台管理員（admin）與最高管理員（sysadmin）。
// 系所管理員機制已移除；系所／學校／入學年度只是規則標籤。
export type Role = 'student' | 'admin' | 'sysadmin'
export type Action =
  | 'readPublishedRule'
  | 'manageOwnRule'
  | 'manageOfficialRules'
  | 'deleteAnyRule'
  | 'readPersonalData'

export interface CanInput {
  role: Role
  actorUserId: string
  action: Action
  subjectUserId?: string | null
}

export function isPlatformAdmin(role: string): boolean {
  return role === 'admin' || role === 'sysadmin'
}

export function can(input: CanInput): boolean {
  const { role, actorUserId, action, subjectUserId } = input
  switch (action) {
    case 'readPublishedRule':
      return true
    case 'manageOwnRule':
      return role === 'student' || isPlatformAdmin(role)
    case 'manageOfficialRules':
    case 'deleteAnyRule':
      return isPlatformAdmin(role)
    case 'readPersonalData':
      return subjectUserId === actorUserId
    default:
      return false
  }
}
