import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { evaluate } from './engine'
import { validateRule } from './schema'

function loadSeed() {
  const raw: unknown = JSON.parse(readFileSync('db/seed/rules/113-cse.json', 'utf8'))
  const validation = validateRule(raw)
  if (!validation.ok) {
    throw new Error(validation.problems.map((problem) => `${problem.field} ${problem.reason}`).join('；'))
  }
  return validation.rule
}

const rule = loadSeed()

describe('113 CSE seed rule', () => {
  it('only 跨域永續 has a subcategory minimum; the other domains only have max 4', () => {
    const subs = rule.advanced?.subCategories ?? []
    expect(subs.find((sub) => sub.id === 'domainSustain')).toMatchObject({ minCredits: 2, maxCredits: 4 })
    for (const id of ['domainHuman', 'domainSociety', 'domainTech']) {
      expect(subs.find((sub) => sub.id === id)).toMatchObject({ minCredits: 0, maxCredits: 4 })
    }
  })

  it('AIS type=通識 falls back to CE general, while B9K second languages go to extra-CE pool and flow to ELE', () => {
    const result = evaluate(
      rule,
      [
        {
          code: 'B9M01ZKU',
          name: '社會企業經營與行銷〈全球〉',
          credits: 2,
          status: 'passed',
          score: 90,
          outcome: 'numeric',
          type: '通識',
        },
        { code: 'B9K0203T', name: '韓文(一)', credits: 2, status: 'passed', score: 90, outcome: 'numeric', type: '選修' },
        { code: 'B9K023GS', name: '越南文(一)', credits: 2, status: 'passed', score: 90, outcome: 'numeric', type: '選修' },
      ],
      { scenario: 'completed' },
    )
    const society = result.trace.find((entry) => entry.code === 'B9M01ZKU')
    expect(society?.categoryId).toBe('CE')
    expect(society?.tags).toEqual(expect.arrayContaining(['general']))
    expect(society?.tags).not.toContain('domainSociety')
    for (const code of ['B9K0203T', 'B9K023GS']) {
      const lang = result.trace.find((entry) => entry.code === code)
      expect(lang?.categoryId).toBe('ELE')
      expect(lang?.countedCredits).toBe(2)
      expect(lang?.tags).toEqual(expect.arrayContaining(['extraCE', 'foreignLang']))
      expect(lang?.tags).not.toContain('general')
    }
    expect(result.categories.find((c) => c.id === 'CE')?.countedCredits).toBe(2)
    expect(result.categories.find((c) => c.id === 'ELE')?.countedCredits).toBe(4)
    expect(result.subCategories.find((sub) => sub.id === 'inner')?.countedCredits).toBe(0)
    expect(result.categories.map((c) => c.id)).toEqual(['CE', 'REQ', 'ELE'])
  })

  it('extra CE beyond 博雅 domain caps and second languages count as 外系選修 up to 8 credits', () => {
    const passed = (code: string, name: string, credits: number, type: string, secondaryArea?: string) => ({
      code,
      name,
      credits,
      status: 'passed',
      score: 90,
      outcome: 'numeric',
      type,
      ...(secondaryArea ? { primaryArea: '博雅課程', secondaryArea } : {}),
    })
    const result = evaluate(
      rule,
      [
        // 人文探索 6 → 4 計入博雅，2 為額外共同教育（領域來自主檔 secondaryArea）
        passed('B9M014TT', '書法藝術進階【人文探索】', 2, '通識', '人文探索'),
        passed('B9M014TO', '原創音樂歌曲旋律寫作實務【人文探索】', 2, '通識', '人文探索'),
        passed('B9M014V1', '音樂編曲製作與創作應用【人文探索】', 2, '通識', '人文探索'),
        // 科技創新 8 → 4 計入博雅，4 為額外共同教育
        passed('B9M015L3', '『跨校線上課程』大數據：資料採集與視覺化【科技創新】', 2, '通識'),
        passed('B990159U', '[聯盟線上]創新創業創造力養成工作坊【科技創新】', 2, '選修'),
        passed('B9M014LV', '氣候變遷與科技創新(科技)', 2, '通識'),
        passed('B9M014LV2', '科技創新概論【科技創新】', 2, '通識', '科技創新'),
        // 共同教育必修 28 的固定科目
        passed('B9K014DF', '國文（上）（國文領域）', 2, '必修'),
        passed('B9K014HC', '國文（下）（國文領域）', 2, '必修'),
        passed('B9D01968', '英文(大一英文)', 2, '必修'),
        passed('B9D01969', '英文(大一英文)', 2, '必修'),
        passed('B9M01Z64', '海洋科學概論', 2, '必修'),
        passed('B9M01024', '人工智慧概論', 2, '必修'),
        passed('B9K0203T', '韓文(一)', 2, '選修'),
        passed('B9K023GS', '越南文(一)', 2, '選修'),
        // 額外共同教育第 9、10 學分：超過 8 上限不計
        passed('B9K0203U', '韓文(二)', 2, '選修'),
        passed('B9K023GT', '越南文(二)', 2, '選修'),
      ],
      { scenario: 'completed' },
    )
    const ce = result.categories.find((c) => c.id === 'CE')
    // 國文4＋大一英文4＋海科2＋AI2＋博雅(人文4＋科技4)＝20
    expect(ce?.countedCredits).toBe(20)
    expect(ce?.earnedCredits).toBe(20)
    expect(result.subCategories.find((sub) => sub.id === 'general')?.countedCredits).toBe(8)
    // 額外共同教育：博雅超額 6＋第二外語 8＝14，只轉 8 到 ELE，其餘 6 不計
    const ele = result.categories.find((c) => c.id === 'ELE')
    expect(ele?.countedCredits).toBe(8)
    expect(result.subCategories.find((sub) => sub.id === 'inner')?.countedCredits).toBe(0)
    expect(result.total.countedCredits).toBe(28)
  })

  it('credit-bearing exempt (抵) 進階英文 counts toward advancedEnglish; 0-credit exempt stays evidence only', () => {
    const result = evaluate(
      rule,
      [
        { code: 'B9D023KP', name: '進階英文', credits: 2, status: 'unknown', outcome: 'exempt', type: '必修' },
        { code: 'B9603TVS', name: '英文畢業門檻', credits: 0, status: 'unknown', outcome: 'exempt', type: '抵' },
      ],
      { scenario: 'completed' },
    )
    expect(result.categories.find((c) => c.id === 'CE')?.countedCredits).toBe(2)
    expect(result.subCategories.find((sub) => sub.id === 'advancedEnglish')?.countedCredits).toBe(2)
    expect(result.trace.find((entry) => entry.code === 'B9603TVS')?.countedCredits).toBe(0)
  })

  it('manual assignment can move a 博雅 course into 社會脈動 without losing general tag', () => {
    const records = [
      {
        code: 'B9M01ZKU',
        name: '社會企業經營與行銷〈全球〉',
        credits: 2,
        status: 'passed',
        score: 90,
        outcome: 'numeric',
        type: '通識',
      },
    ]
    const withoutTag = evaluate(rule, records, { scenario: 'completed' })
    expect(withoutTag.subCategories.find((sub) => sub.id === 'domainSociety')?.countedCredits).toBe(0)
    const withTag = evaluate(rule, records, {
      scenario: 'completed',
      assignments: { B9M01ZKU: { tags: ['domainSociety'] } },
    })
    expect(withTag.subCategories.find((sub) => sub.id === 'domainSociety')?.countedCredits).toBe(2)
    expect(withTag.subCategories.find((sub) => sub.id === 'general')?.countedCredits).toBe(2)
  })

  it('required-course aliases and AIS sequence prefixes match without guessing 上／下', () => {
    const result = evaluate(
      rule,
      [
        { code: 'B5711M97', name: '微積分', credits: 3, status: 'passed', score: 80, outcome: 'numeric', type: '必修' },
        { code: 'B5721M97', name: '微積分', credits: 3, status: 'passed', score: 80, outcome: 'numeric', type: '必修' },
        {
          code: 'B57030UG',
          name: '28-資工系專題(一)',
          credits: 3,
          status: 'passed',
          score: 80,
          outcome: 'numeric',
          type: '選修',
        },
      ],
      { scenario: 'completed' },
    )
    expect(result.requirements[0]?.matched).toEqual(expect.arrayContaining(['微積分(上)', '微積分(下)', '資工系專題(一)']))
    expect(result.requirements[0]?.missing).not.toContain('微積分(上)')
    expect(result.requirements[0]?.missing).not.toContain('資工系專題(一)')
  })

  it('CSE master-level M57 courses count as inner electives', () => {
    const result = evaluate(
      rule,
      [{ code: 'M5701N5J', name: '資料探勘', credits: 3, status: 'passed', score: 90, outcome: 'numeric', type: '選修' }],
      { scenario: 'completed' },
    )
    const trace = result.trace.find((entry) => entry.code === 'M5701N5J')
    expect(trace?.categoryId).toBe('ELE')
    expect(trace?.tags).toContain('inner')
    expect(result.subCategories.find((sub) => sub.id === 'inner')?.countedCredits).toBe(3)
  })

  it('課程主檔欄位（secondaryArea／primaryArea）驅動博雅領域與體育分類，課號前綴對應語文與白名單', () => {
    const result = evaluate(
      rule,
      [
        // 同為 B9M 前綴，領域由主檔 secondaryArea 決定
        {
          code: 'B9M014TT',
          name: '書法藝術進階【人文探索】',
          credits: 2,
          status: 'passed',
          score: 90,
          outcome: 'numeric',
          type: '通識',
          primaryArea: '博雅課程',
          secondaryArea: '人文探索',
        },
        {
          code: 'B9M016A5',
          name: '永續、碳管理與淨零【跨域永續】',
          credits: 2,
          status: 'passed',
          score: 90,
          outcome: 'numeric',
          type: '通識',
          primaryArea: '博雅課程',
          secondaryArea: '跨域永續',
        },
        // 主檔查無領域 → B9M fallback 只加 general，不猜領域
        { code: 'B9M999XX', name: '未知領域博雅', credits: 2, status: 'passed', score: 90, outcome: 'numeric', type: '通識' },
        // 體育前綴（B92 排球初 primaryArea 是「一般」也算體育）
        { code: 'B92G74M1', name: '排球(初)', credits: 0, status: 'passed', score: 90, outcome: 'numeric', type: '必修' },
        {
          code: 'B92D2G65',
          name: '重量訓練',
          credits: 0,
          status: 'passed',
          score: 90,
          outcome: 'numeric',
          type: '必修',
          primaryArea: '體育課程',
        },
        // 語文：課號白名單／前綴
        { code: 'B9K014HC', name: '國文（下）（國文領域）', credits: 2, status: 'passed', score: 90, outcome: 'numeric', type: '必修' },
        { code: 'B9D01969', name: '英文(大一英文)', credits: 2, status: 'passed', score: 90, outcome: 'numeric', type: '必修' },
        { code: 'B9D023KP', name: '商用實務英文 (進階英文-中級)', credits: 2, status: 'passed', score: 90, outcome: 'numeric', type: '選修' },
        { code: 'B9D03TVQ', name: '英文精進', credits: 0, status: 'passed', score: 90, outcome: 'numeric', type: '必修' },
      ],
      { scenario: 'completed' },
    )
    const byCode = (code: string) => result.trace.find((entry) => entry.code === code)
    expect(byCode('B9M014TT')?.tags).toEqual(expect.arrayContaining(['general', 'domainHuman']))
    expect(byCode('B9M016A5')?.tags).toEqual(expect.arrayContaining(['general', 'domainSustain']))
    expect(byCode('B9M999XX')?.tags).toEqual(['general', 'extraCE'])
    expect(byCode('B92G74M1')?.categoryId).toBe('CE')
    expect(byCode('B92G74M1')?.tags).toContain('pe')
    expect(byCode('B92D2G65')?.tags).toContain('pe')
    expect(byCode('B9K014HC')?.tags).toContain('chinese')
    expect(byCode('B9D01969')?.tags).toContain('freshmanEnglish')
    expect(byCode('B9D023KP')?.tags).toContain('advancedEnglish')
    expect(byCode('B9D03TVQ')?.tags).toContain('english')
    expect(result.subCategories.find((sub) => sub.id === 'domainSustain')?.countedCredits).toBe(2)
    expect(result.subCategories.find((sub) => sub.id === 'domainHuman')?.countedCredits).toBe(2)
  })
})
