import {
  BookOpenCheck,
  CalendarDays,
  ChartNoAxesCombined,
  GraduationCap,
  ScrollText,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'

export type TabKey = 'progress' | 'grades' | 'plan' | 'records'
export type AdminTabKey = 'rules' | 'users'

export type NavItem = {
  key: string
  label: string
  short: string
  description: string
  icon: LucideIcon
  href: string
  /** 搜尋用的同義詞與相關功能，不必顯示在畫面上。 */
  keywords?: readonly string[]
}

export const navItems: NavItem[] = [
  {
    key: 'progress',
    label: '畢業進度',
    short: '進度',
    description: '學分與畢業門檻總覽',
    icon: GraduationCap,
    href: '/',
    keywords: ['畢業', '學分', '門檻', '規則', '缺額', '進度', '檢核', 'checklist', '目標', '總覽'],
  },
  {
    key: 'grades',
    label: '成績分析',
    short: '成績',
    description: 'GPA 趨勢與成績分佈',
    icon: ChartNoAxesCombined,
    href: '/grades',
    keywords: ['GPA', '成績', '等第', '平均', '分佈', '學分', '計算方式'],
  },
  {
    key: 'plan',
    label: '課表規劃',
    short: '課表',
    description: '本學期課程與排課',
    icon: CalendarDays,
    href: '/plan',
    keywords: ['課表', '排課', '選課', '課程', '衝堂', '學期', '規劃', '志願', '試算'],
  },
  {
    key: 'records',
    label: '修課紀錄',
    short: '紀錄',
    description: '歷年修課明細與分類',
    icon: BookOpenCheck,
    href: '/records',
    keywords: ['修課', '紀錄', '成績', '抵免', '手動', '分類', '同步', 'AIS', '匯入'],
  },
]

export function pathForTab(tab: TabKey): string {
  return navItems.find((item) => item.key === tab)?.href ?? '/'
}

export function tabForPath(path: string): TabKey {
  const clean = path.split('?')[0]
  if (clean === '/grades') return 'grades'
  if (clean === '/plan') return 'plan'
  if (clean === '/records') return 'records'
  return 'progress'
}

export const adminNavItems: NavItem[] = [
  {
    key: 'rules',
    label: '規則管理',
    short: '規則',
    description: '畢業規則草稿、發布、副本與測試',
    icon: ScrollText,
    href: '/admin',
    keywords: ['規則', '畢業規則', '發布', '草稿', '副本', '測試', '管理'],
  },
  {
    key: 'users',
    label: '帳號管理',
    short: '帳號',
    description: '指派管理員與檢視使用者',
    icon: UsersRound,
    href: '/admin/users',
    keywords: ['帳號', '使用者', '角色', '管理員', '權限', '學生', '指派'],
  },
]

export function adminTabForPath(path: string): AdminTabKey {
  const clean = path.split('?')[0]
  return clean.startsWith('/admin/users') ? 'users' : 'rules'
}
