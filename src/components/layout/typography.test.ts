import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const src = join(root, 'src')

function collect(dir: string): string[] {
  const files: string[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      const rel = relative(src, full).replaceAll('\\', '/')
      if (rel === 'components/ui' || rel === 'design-system' || rel === 'test') continue
      files.push(...collect(full))
    } else if (/\.(tsx?|css)$/.test(name) && !/\.test\./.test(name)) {
      files.push(full)
    }
  }
  return files
}

describe('字體層級系統', () => {
  it('tokens.css 與 index.css 定義完整語意字級', () => {
    const tokens = readFileSync(join(src, 'design-system/tokens.css'), 'utf8')
    const css = readFileSync(join(src, 'index.css'), 'utf8')
    for (const level of ['display', 'h1', 'h2', 'h3', 'h4', 'lead', 'body', 'small', 'caption', 'overline']) {
      expect(tokens).toContain(`--type-${level}-size`)
      expect(css).toContain(`@utility text-${level}`)
    }
    expect(css).toContain('@utility text-logo')
  })

  it('應用層不再出現臨時字級或舊 Tailwind 字級 class', () => {
    const offenders: string[] = []
    const legacy = /(?:^|[\s"'`])(?:text-(?:xs|sm|base|lg|xl|2xl|3xl|4xl)|text-\[\d+px\])(?=$|[\s"'`])/
    for (const file of collect(src)) {
      const source = readFileSync(file, 'utf8')
      source.split(/\r?\n/).forEach((line, index) => {
        if (legacy.test(line)) {
          offenders.push(`${relative(root, file)}:${index + 1}: ${line.trim()}`)
        }
      })
    }
    expect(offenders).toEqual([])
  })

  it('標題元素不使用內文或說明字級', () => {
    const offenders: string[] = []
    for (const file of collect(src)) {
      const source = readFileSync(file, 'utf8')
      source.split(/\r?\n/).forEach((line, index) => {
        if (/<h[1-6]\b/.test(line) && /text-(body|small|caption|overline|lead)\b/.test(line)) {
          offenders.push(`${relative(root, file)}:${index + 1}: ${line.trim()}`)
        }
      })
    }
    expect(offenders).toEqual([])
  })
})
