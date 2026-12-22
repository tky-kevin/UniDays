import { describe, expect, it } from 'vitest'
import { categoryForRequirementKind, requirementKindForCategory } from './category'

describe('課程分類與需求模型的保守對應', () => {
  it('常見領域名稱可對應課程主檔 requirement_kind', () => {
    expect(requirementKindForCategory({ id: 'CE', name: '共同教育' })).toBe('generalEducation')
    expect(requirementKindForCategory({ id: 'REQ', name: '專業必修' })).toBe('required')
    expect(requirementKindForCategory({ id: 'ELE', name: '選修' })).toBe('elective')
    expect(requirementKindForCategory({ id: 'CE', name: '必修' })).toBe('required')
    expect(requirementKindForCategory({ id: 'custom-1', name: '雙主修' })).toBeNull()
  })

  it('課程主檔種類可回預設模型領域 ID', () => {
    expect(categoryForRequirementKind('generalEducation')).toBe('CE')
    expect(categoryForRequirementKind('required')).toBe('REQ')
    expect(categoryForRequirementKind('elective')).toBe('ELE')
    expect(categoryForRequirementKind('unknown')).toBe('unknown')
    expect(categoryForRequirementKind(null)).toBe('unknown')
  })
})
