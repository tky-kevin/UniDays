// 產出正式文件 PDF：Markdown（含 Mermaid 圖）→ 自訂列印樣式 HTML → Chrome PDF。
// 用法：node scripts/docs/export-pdf.mjs [--out <資料夾>] [--only SRD,SDD,TD,URD,README]
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { marked } from 'marked'
import puppeteer from 'puppeteer'

const ROOT = process.cwd()
const REPO_BLOB = 'https://github.com/tky-kevin/UniDays/blob/main/'
const REPO_TREE = 'https://github.com/tky-kevin/UniDays/tree/main/'

const documents = [
  {
    id: 'URD',
    source: 'docs/requirements/urd.md',
    filename: 'UniDays_URD_使用者需求文件.pdf',
    footer: 'UniDays 使用者需求文件（URD）',
  },
  {
    id: 'SRD',
    source: 'docs/requirements/srs.md',
    filename: 'UniDays_SRD_軟體需求文件.pdf',
    footer: 'UniDays 軟體需求文件（SRD）',
  },
  {
    id: 'SDD',
    source: 'docs/design/sdd.md',
    filename: 'UniDays_SDD_軟體設計文件.pdf',
    footer: 'UniDays 軟體設計文件（SDD）',
  },
  {
    id: 'TD',
    source: 'docs/design/test-plan.md',
    filename: 'UniDays_TD_測試文件.pdf',
    footer: 'UniDays 測試文件（TD／STD）',
  },
  {
    id: 'README',
    source: 'README.md',
    filename: 'UniDays_README.pdf',
    footer: 'UniDays README',
  },
]

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : fallback
}

const downloads = path.join(os.homedir(), 'Downloads')
const outDir = path.resolve(arg('out', downloads))
const only = arg('only', '')
const selected = only
  ? documents.filter((doc) => only.split(',').map((value) => value.trim().toUpperCase()).includes(doc.id))
  : documents
mkdirSync(outDir, { recursive: true })

const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'unidays-pdf-'))

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function resolveMarkdownLinks(markdown, sourcePath) {
  const sourceDir = path.dirname(sourcePath)
  return markdown.replace(/(!?)\[([^\]]*)\]\(([^)]+)\)/g, (full, bang, label, rawTarget) => {
    const target = rawTarget.trim()
    if (/^(https?:|mailto:|#|data:)/i.test(target)) return full
    const [filePart, hashPart] = target.split('#')
    const absolute = path.resolve(sourceDir, filePart)
    const repoRelative = path.relative(ROOT, absolute).replaceAll('\\', '/')
    if (bang) {
      if (!existsSync(absolute)) return full
      return `![${label}](file:///${absolute.replaceAll('\\', '/')})`
    }
    const isMarkdown = absolute.endsWith('.md')
    const isDirectory = existsSync(absolute) && !isMarkdown && !path.extname(absolute)
    const url = `${isDirectory ? REPO_TREE : REPO_BLOB}${repoRelative}${isDirectory && !repoRelative.endsWith('/') ? '/' : ''}${hashPart ? `#${hashPart}` : ''}`
    return `[${label}](${url})`
  })
}

function extractMermaid(markdown) {
  const diagrams = []
  const text = markdown.replace(/```mermaid\r?\n([\s\S]*?)```/g, (_full, code) => {
    const index = diagrams.length
    diagrams.push(code.replace(/\r\n/g, '\n').trim())
    return `\n\nUNIDAYS_MERMAID_${index}\n\n`
  })
  return { text, diagrams }
}

function renderMermaidDiagrams(diagrams, workDir) {
  const rendered = []
  for (let index = 0; index < diagrams.length; index += 1) {
    const input = path.join(workDir, `diagram-${index}.mmd`)
    const output = path.join(workDir, `diagram-${index}.svg`)
    writeFileSync(input, diagrams[index], 'utf8')
    const result = spawnSync(
      process.execPath,
      [path.join(ROOT, 'node_modules/@mermaid-js/mermaid-cli/src/cli.js'), '-i', input, '-o', output, '-b', 'white', '-t', 'default', '-q'],
      { cwd: ROOT, encoding: 'utf8' },
    )
    if (result.status !== 0 || !existsSync(output)) {
      throw new Error(`Mermaid 圖 ${index} 產生失敗：${result.stderr || result.stdout || result.error}`)
    }
    const svg = readFileSync(output, 'utf8')
    rendered.push(`data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`)
  }
  return rendered
}

const css = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body {
  margin: 0;
  color: #1f2937;
  font-family: "Microsoft JhengHei", "Noto Sans TC", "Segoe UI", "PingFang TC", sans-serif;
  font-size: 10.2pt;
  line-height: 1.66;
  word-break: break-word;
}
h1, h2, h3, h4, h5 { color: #0f172a; font-weight: 700; line-height: 1.35; }
h1 {
  font-size: 23pt;
  margin: 0 0 10pt;
  padding: 0 0 10pt;
  border-bottom: 4pt solid #0f4c81;
  letter-spacing: 0.2pt;
}
h2 {
  font-size: 15pt;
  margin: 20pt 0 8pt;
  padding: 3pt 0 4pt 8pt;
  border-left: 5pt solid #0f4c81;
  background: #eef4fa;
  page-break-after: avoid;
}
h3 { font-size: 12.2pt; margin: 14pt 0 6pt; padding-bottom: 2pt; border-bottom: 1pt solid #d7e0ea; page-break-after: avoid; }
h4 { font-size: 11pt; margin: 11pt 0 4pt; page-break-after: avoid; }
p { margin: 5pt 0; }
ul, ol { margin: 4pt 0 7pt; padding-left: 20pt; }
li { margin: 2pt 0; }
li > p { margin: 2pt 0; }
a { color: #0f4c81; text-decoration: none; word-break: break-all; }
code {
  font-family: Consolas, "Cascadia Mono", "Courier New", monospace;
  font-size: 0.88em;
  background: #f1f5f9;
  color: #0f172a;
  padding: 1px 3px;
  border-radius: 3px;
  word-break: break-word;
}
pre {
  background: #f8fafc;
  border: 1pt solid #d7e0ea;
  border-radius: 5pt;
  padding: 8pt 10pt;
  margin: 7pt 0;
  white-space: pre-wrap;
  word-break: break-word;
  page-break-inside: avoid;
  font-size: 8.6pt;
  line-height: 1.5;
}
pre code { background: transparent; padding: 0; font-size: inherit; }
blockquote {
  margin: 7pt 0;
  padding: 6pt 10pt;
  border-left: 3.5pt solid #7aa7cf;
  background: #f5f9fd;
  color: #334155;
  page-break-inside: avoid;
}
blockquote p { margin: 3pt 0; }
table {
  width: 100%;
  border-collapse: collapse;
  margin: 8pt 0 12pt;
  font-size: 8.6pt;
  line-height: 1.48;
  table-layout: auto;
}
thead { display: table-header-group; }
tr { page-break-inside: avoid; }
th, td {
  border: 0.7pt solid #bfcbd9;
  padding: 4.5pt 5.5pt;
  vertical-align: top;
  text-align: left;
  overflow-wrap: anywhere;
}
th { background: #e8f0f8; color: #0f172a; font-weight: 700; }
tbody tr:nth-child(even) { background: #fafcfe; }
hr { border: 0; border-top: 1pt solid #d7e0ea; margin: 14pt 0; }
img { max-width: 100%; height: auto; }
figure.diagram {
  margin: 10pt 0 14pt;
  padding: 8pt;
  border: 0.8pt solid #d7e0ea;
  border-radius: 6pt;
  background: #ffffff;
  text-align: center;
  page-break-inside: avoid;
}
figure.diagram img { max-width: 100%; max-height: 215mm; width: auto; height: auto; }
figure.diagram figcaption { margin-top: 4pt; font-size: 8.4pt; color: #64748b; }
.doc-meta { margin-top: -4pt; color: #475569; }
`

function buildHtml(markdown, diagrams) {
  const html = marked.parse(markdown, { gfm: true, breaks: false })
  let output = html
  diagrams.forEach((dataUri, index) => {
    const placeholder = `<p>UNIDAYS_MERMAID_${index}</p>`
    const replacement = `<figure class="diagram"><img alt="Mermaid 圖 ${index + 1}" src="${dataUri}"></figure>`
    output = output.replace(placeholder, replacement)
  })
  // Mermaid code block 若被 marked 以不同方式包成段落，也一併替換。
  diagrams.forEach((dataUri, index) => {
    const pattern = new RegExp(`UNIDAYS_MERMAID_${index}`, 'g')
    output = output.replace(pattern, `<figure class="diagram"><img alt="Mermaid 圖 ${index + 1}" src="${dataUri}"></figure>`)
  })
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<title>UniDays</title>
<style>${css}</style>
</head>
<body>${output}</body>
</html>`
}

const browser = await puppeteer.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--allow-file-access-from-files', '--font-render-hinting=none'],
})

try {
  for (const doc of selected) {
    const sourcePath = path.resolve(ROOT, doc.source)
    const raw = readFileSync(sourcePath, 'utf8').replace(/\r\n/g, '\n')
    const resolvedLinks = resolveMarkdownLinks(raw, sourcePath)
    const { text: markdownWithPlaceholders, diagrams: mermaidBlocks } = extractMermaid(resolvedLinks)
    const workDir = path.join(tempRoot, doc.id)
    mkdirSync(workDir, { recursive: true })
    const renderedDiagrams = renderMermaidDiagrams(mermaidBlocks, workDir)
    const html = buildHtml(markdownWithPlaceholders, renderedDiagrams)

    const page = await browser.newPage()
    await page.setViewport({ width: 1000, height: 1400, deviceScaleFactor: 1 })
    await page.setContent(html, { waitUntil: ['load', 'networkidle0'] })
    await page.evaluateHandle('document.fonts.ready')
    const target = path.join(outDir, doc.filename)
    await page.pdf({
      path: target,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: `<div style="width:100%;font-size:7.5pt;color:#64748b;font-family:'Microsoft JhengHei',sans-serif;padding:0 15mm;display:flex;justify-content:space-between;">
        <span>${escapeHtml(doc.footer)}</span>
        <span>第 <span class="pageNumber"></span> / <span class="totalPages"></span> 頁</span>
      </div>`,
      margin: { top: '17mm', right: '14mm', bottom: '17mm', left: '14mm' },
      timeout: 120_000,
    })
    await page.close()
    const size = existsSync(target) ? readFileSync(target).length : 0
    console.log(`PDF: ${target} (${Math.round(size / 1024)} KB, Mermaid ${renderedDiagrams.length} 張)`)
  }
} finally {
  await browser.close()
  rmSync(tempRoot, { recursive: true, force: true })
}
