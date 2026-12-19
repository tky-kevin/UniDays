// 管理端規則編輯器：表單為主、JSON fallback。
// 只處理規則包常用欄位；未顯示的欄位原樣保留，進階編輯仍可切回 JSON。
import type { ReactNode } from 'react'

type Payload = Record<string, unknown>

interface RuleNode {
  id?: string
  kind?: string
  name?: string
  clauseId?: string
  required?: boolean
  min?: number
  poolId?: string
  selectors?: string[]
  courses?: string[]
  mode?: string
  minCount?: number
  minCredits?: number
  statusKey?: string
  children?: RuleNode[]
  [key: string]: unknown
}

interface Pool {
  poolId?: string
  name?: string
  min?: number
  max?: number
  selectors?: string[]
  [key: string]: unknown
}

interface Cap {
  capId?: string
  name?: string
  max?: number
  scope?: string
  poolId?: string
  selectors?: string[]
  clauseId?: string
  [key: string]: unknown
}

interface Source {
  sourceId?: string
  title?: string
  url?: string
  locator?: string
  [key: string]: unknown
}

interface Clause {
  clauseId?: string
  sourceId?: string
  text?: string
  locator?: string
  reading?: string
  [key: string]: unknown
}

const KINDS = ['total', 'pool', 'credits', 'courseSet', 'status', 'and', 'or']
const MODES = ['', 'all', 'any', 'minCount', 'credits']

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function numberOf(value: unknown): number | '' {
  return typeof value === 'number' && Number.isFinite(value) ? value : ''
}

function listValue(value: unknown): string {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').join(', ') : ''
}

function listOf(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint ? <small className="field-hint">{hint}</small> : null}
    </label>
  )
}

function TextInput({
  value,
  onChange,
  readOnly,
  placeholder,
}: {
  value: string
  onChange: (value: string) => void
  readOnly: boolean
  placeholder?: string
}) {
  return (
    <input
      value={value}
      readOnly={readOnly}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

function NumberInput({
  value,
  onChange,
  readOnly,
  min,
}: {
  value: number | ''
  onChange: (value: number | undefined) => void
  readOnly: boolean
  min?: number
}) {
  return (
    <input
      type="number"
      value={value}
      min={min}
      readOnly={readOnly}
      onChange={(event) => {
        const next = event.target.value
        onChange(next === '' ? undefined : Number(next))
      }}
    />
  )
}

function NodeEditor({
  node,
  path,
  readOnly,
  onChange,
  onRemove,
}: {
  node: RuleNode
  path: string
  readOnly: boolean
  onChange: (next: RuleNode) => void
  onRemove: () => void
}) {
  const patch = (value: Partial<RuleNode>) => onChange({ ...node, ...value })
  const children = asArray<RuleNode>(node.children)

  return (
    <div className="node-card">
      <div className="node-card-head">
        <strong>{node.name || node.id || '未命名條件'}</strong>
        <span className="empty-note">{path}</span>
        {!readOnly ? (
          <button type="button" className="text-button danger" onClick={onRemove}>
            刪除條件
          </button>
        ) : null}
      </div>
      <div className="field-row">
        <Field label="ID">
          <TextInput value={text(node.id)} readOnly={readOnly} onChange={(value) => patch({ id: value })} />
        </Field>
        <Field label="名稱">
          <TextInput value={text(node.name)} readOnly={readOnly} onChange={(value) => patch({ name: value })} />
        </Field>
        <Field label="類型">
          <select
            value={text(node.kind)}
            disabled={readOnly}
            onChange={(event) => patch({ kind: event.target.value })}
          >
            {KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {kind}
              </option>
            ))}
          </select>
        </Field>
        <Field label="條文 ID">
          <TextInput
            value={text(node.clauseId)}
            readOnly={readOnly}
            onChange={(value) => patch({ clauseId: value })}
          />
        </Field>
      </div>

      <div className="field-row">
        <label className="field field-check">
          <input
            type="checkbox"
            checked={node.required !== false}
            disabled={readOnly}
            onChange={(event) => patch({ required: event.target.checked })}
          />
          <span>必要條件</span>
        </label>
        {node.kind === 'total' || node.kind === 'pool' || node.kind === 'credits' ? (
          <Field label="門檻 min">
            <NumberInput
              value={numberOf(node.min)}
              readOnly={readOnly}
              min={0}
              onChange={(value) => patch({ min: value })}
            />
          </Field>
        ) : null}
        {node.kind === 'pool' ? (
          <Field label="poolId">
            <TextInput
              value={text(node.poolId)}
              readOnly={readOnly}
              onChange={(value) => patch({ poolId: value })}
            />
          </Field>
        ) : null}
        {node.kind === 'status' ? (
          <Field label="statusKey">
            <TextInput
              value={text(node.statusKey)}
              readOnly={readOnly}
              onChange={(value) => patch({ statusKey: value })}
            />
          </Field>
        ) : null}
        {node.kind === 'courseSet' ? (
          <>
            <Field label="模式">
              <select
                value={text(node.mode)}
                disabled={readOnly}
                onChange={(event) => patch({ mode: event.target.value })}
              >
                {MODES.map((mode) => (
                  <option key={mode || 'none'} value={mode}>
                    {mode || '（未指定）'}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="minCount">
              <NumberInput
                value={numberOf(node.minCount)}
                readOnly={readOnly}
                min={0}
                onChange={(value) => patch({ minCount: value })}
              />
            </Field>
            <Field label="minCredits">
              <NumberInput
                value={numberOf(node.minCredits)}
                readOnly={readOnly}
                min={0}
                onChange={(value) => patch({ minCredits: value })}
              />
            </Field>
          </>
        ) : null}
      </div>

      {node.kind === 'credits' || node.kind === 'pool' || node.kind === 'courseSet' ? (
        <Field label="selectors（逗號分隔）" hint="例：category:CE, tag:english">
          <TextInput
            value={listValue(node.selectors)}
            readOnly={readOnly}
            onChange={(value) => patch({ selectors: listOf(value) })}
          />
        </Field>
      ) : null}
      {node.kind === 'courseSet' ? (
        <Field label="courses（逗號分隔）">
          <TextInput
            value={listValue(node.courses)}
            readOnly={readOnly}
            onChange={(value) => patch({ courses: listOf(value) })}
          />
        </Field>
      ) : null}

      {node.kind === 'and' || node.kind === 'or' ? (
        <div className="node-children">
          <div className="node-children-head">
            <strong>子條件</strong>
            {!readOnly ? (
              <button
                type="button"
                className="button-secondary inline-button"
                onClick={() =>
                  patch({
                    children: [
                      ...children,
                      { id: `R-${children.length + 1}`, kind: 'credits', name: '新子條件', required: true, min: 0 },
                    ],
                  })
                }
              >
                新增子條件
              </button>
            ) : null}
          </div>
          {children.map((child, index) => (
            <NodeEditor
              key={`${child.id ?? 'node'}-${index}`}
              node={child}
              path={`${path}.children[${index}]`}
              readOnly={readOnly}
              onChange={(next) =>
                patch({ children: children.map((entry, position) => (position === index ? next : entry)) })
              }
              onRemove={() => patch({ children: children.filter((_, position) => position !== index) })}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}

export interface StructuredRuleEditorProps {
  payload: Payload
  readOnly: boolean
  onChange: (next: Payload) => void
}

export function StructuredRuleEditor({ payload, readOnly, onChange }: StructuredRuleEditorProps) {
  const requirements = asArray<RuleNode>(payload.requirements)
  const allocation = (typeof payload.allocation === 'object' && payload.allocation !== null
    ? payload.allocation
    : {}) as Record<string, unknown>
  const pools = asArray<Pool>(allocation.pools)
  const caps = asArray<Cap>(allocation.caps)
  const sources = asArray<Source>(payload.sources)
  const clauses = asArray<Clause>(payload.clauses)

  const patchPayload = (patch: Record<string, unknown>) => onChange({ ...payload, ...patch })
  const patchAllocation = (patch: Record<string, unknown>) =>
    patchPayload({ allocation: { ...allocation, ...patch } })

  return (
    <div className="structured-editor">
      <section className="form-section" aria-labelledby="form-basic">
        <h4 id="form-basic">基本資料</h4>
        <div className="field-row">
          <Field label="標題">
            <TextInput
              value={text(payload.title)}
              readOnly={readOnly}
              onChange={(value) => patchPayload({ title: value })}
            />
          </Field>
          <Field label="bundleId">
            <TextInput
              value={text(payload.bundleId)}
              readOnly={readOnly}
              onChange={(value) => patchPayload({ bundleId: value })}
            />
          </Field>
          <Field label="schemaVersion">
            <TextInput
              value={text(payload.schemaVersion)}
              readOnly={readOnly}
              onChange={(value) => patchPayload({ schemaVersion: value })}
            />
          </Field>
        </div>
      </section>

      <section className="form-section" aria-labelledby="form-requirements">
        <div className="form-section-head">
          <div>
            <h4 id="form-requirements">條件樹</h4>
            <p className="empty-note">支援 total／pool／credits／courseSet／status／and／or；未顯示的欄位原樣保留。</p>
          </div>
          {!readOnly ? (
            <button
              type="button"
              className="button-secondary inline-button"
              onClick={() =>
                patchPayload({
                  requirements: [
                    ...requirements,
                    { id: `R-${requirements.length + 1}`, kind: 'credits', name: '新條件', required: true, min: 0 },
                  ],
                })
              }
            >
              新增條件
            </button>
          ) : null}
        </div>
        {requirements.map((node, index) => (
          <NodeEditor
            key={`${node.id ?? 'requirement'}-${index}`}
            node={node}
            path={`requirements[${index}]`}
            readOnly={readOnly}
            onChange={(next) =>
              patchPayload({
                requirements: requirements.map((entry, position) => (position === index ? next : entry)),
              })
            }
            onRemove={() => patchPayload({ requirements: requirements.filter((_, position) => position !== index) })}
          />
        ))}
      </section>

      <section className="form-section" aria-labelledby="form-allocation">
        <h4 id="form-allocation">採計池與上限</h4>
        <div className="field-row">
          <Field label="totalMin">
            <NumberInput
              value={numberOf(allocation.totalMin)}
              readOnly={readOnly}
              min={0}
              onChange={(value) => patchAllocation({ totalMin: value })}
            />
          </Field>
          <Field label="precedence（逗號分隔）">
            <TextInput
              value={listValue(allocation.precedence)}
              readOnly={readOnly}
              onChange={(value) => patchAllocation({ precedence: listOf(value) })}
            />
          </Field>
        </div>

        <div className="form-section-head">
          <h4>Pools</h4>
          {!readOnly ? (
            <button
              type="button"
              className="button-secondary inline-button"
              onClick={() => patchAllocation({ pools: [...pools, { poolId: `pool-${pools.length + 1}`, name: '新池', min: 0, selectors: [] }] })}
            >
              新增 Pool
            </button>
          ) : null}
        </div>
        {pools.map((pool, index) => (
          <div className="node-card" key={`${pool.poolId ?? 'pool'}-${index}`}>
            <div className="field-row">
              <Field label="poolId">
                <TextInput
                  value={text(pool.poolId)}
                  readOnly={readOnly}
                  onChange={(value) =>
                    patchAllocation({ pools: pools.map((entry, position) => (position === index ? { ...entry, poolId: value } : entry)) })
                  }
                />
              </Field>
              <Field label="名稱">
                <TextInput
                  value={text(pool.name)}
                  readOnly={readOnly}
                  onChange={(value) =>
                    patchAllocation({ pools: pools.map((entry, position) => (position === index ? { ...entry, name: value } : entry)) })
                  }
                />
              </Field>
              <Field label="min">
                <NumberInput
                  value={numberOf(pool.min)}
                  readOnly={readOnly}
                  min={0}
                  onChange={(value) =>
                    patchAllocation({ pools: pools.map((entry, position) => (position === index ? { ...entry, min: value } : entry)) })
                  }
                />
              </Field>
              <Field label="max">
                <NumberInput
                  value={numberOf(pool.max)}
                  readOnly={readOnly}
                  min={0}
                  onChange={(value) =>
                    patchAllocation({ pools: pools.map((entry, position) => (position === index ? { ...entry, max: value } : entry)) })
                  }
                />
              </Field>
            </div>
            <Field label="selectors（逗號分隔）">
              <TextInput
                value={listValue(pool.selectors)}
                readOnly={readOnly}
                onChange={(value) =>
                  patchAllocation({ pools: pools.map((entry, position) => (position === index ? { ...entry, selectors: listOf(value) } : entry)) })
                }
              />
            </Field>
            {!readOnly ? (
              <button
                type="button"
                className="text-button danger"
                onClick={() => patchAllocation({ pools: pools.filter((_, position) => position !== index) })}
              >
                刪除 Pool
              </button>
            ) : null}
          </div>
        ))}

        <div className="form-section-head">
          <h4>Caps</h4>
          {!readOnly ? (
            <button
              type="button"
              className="button-secondary inline-button"
              onClick={() => patchAllocation({ caps: [...caps, { capId: `CAP-${caps.length + 1}`, name: '新上限', max: 0, selectors: [] }] })}
            >
              新增 Cap
            </button>
          ) : null}
        </div>
        {caps.map((cap, index) => (
          <div className="node-card" key={`${cap.capId ?? 'cap'}-${index}`}>
            <div className="field-row">
              <Field label="capId">
                <TextInput
                  value={text(cap.capId)}
                  readOnly={readOnly}
                  onChange={(value) =>
                    patchAllocation({ caps: caps.map((entry, position) => (position === index ? { ...entry, capId: value } : entry)) })
                  }
                />
              </Field>
              <Field label="名稱">
                <TextInput
                  value={text(cap.name)}
                  readOnly={readOnly}
                  onChange={(value) =>
                    patchAllocation({ caps: caps.map((entry, position) => (position === index ? { ...entry, name: value } : entry)) })
                  }
                />
              </Field>
              <Field label="max">
                <NumberInput
                  value={numberOf(cap.max)}
                  readOnly={readOnly}
                  min={0}
                  onChange={(value) =>
                    patchAllocation({ caps: caps.map((entry, position) => (position === index ? { ...entry, max: value } : entry)) })
                  }
                />
              </Field>
              <Field label="clauseId">
                <TextInput
                  value={text(cap.clauseId)}
                  readOnly={readOnly}
                  onChange={(value) =>
                    patchAllocation({ caps: caps.map((entry, position) => (position === index ? { ...entry, clauseId: value } : entry)) })
                  }
                />
              </Field>
              <Field label="scope">
                <select
                  value={text(cap.scope)}
                  disabled={readOnly}
                  onChange={(event) =>
                    patchAllocation({ caps: caps.map((entry, position) => (position === index ? { ...entry, scope: event.target.value } : entry)) })
                  }
                >
                  <option value="">（預設 total）</option>
                  <option value="pool">pool</option>
                  <option value="global">global</option>
                </select>
              </Field>
              <Field label="poolId">
                <TextInput
                  value={text(cap.poolId)}
                  readOnly={readOnly}
                  onChange={(value) =>
                    patchAllocation({ caps: caps.map((entry, position) => (position === index ? { ...entry, poolId: value } : entry)) })
                  }
                />
              </Field>
            </div>
            <Field label="selectors（逗號分隔）">
              <TextInput
                value={listValue(cap.selectors)}
                readOnly={readOnly}
                onChange={(value) =>
                  patchAllocation({ caps: caps.map((entry, position) => (position === index ? { ...entry, selectors: listOf(value) } : entry)) })
                }
              />
            </Field>
            {!readOnly ? (
              <button
                type="button"
                className="text-button danger"
                onClick={() => patchAllocation({ caps: caps.filter((_, position) => position !== index) })}
              >
                刪除 Cap
              </button>
            ) : null}
          </div>
        ))}
      </section>

      <section className="form-section" aria-labelledby="form-sources">
        <div className="form-section-head">
          <h4 id="form-sources">來源</h4>
          {!readOnly ? (
            <button
              type="button"
              className="button-secondary inline-button"
              onClick={() => patchPayload({ sources: [...sources, { sourceId: `S-${sources.length + 1}`, title: '新來源', url: '', locator: '' }] })}
            >
              新增來源
            </button>
          ) : null}
        </div>
        {sources.map((source, index) => (
          <div className="node-card" key={`${source.sourceId ?? 'source'}-${index}`}>
            <div className="field-row">
              <Field label="sourceId">
                <TextInput
                  value={text(source.sourceId)}
                  readOnly={readOnly}
                  onChange={(value) =>
                    patchPayload({ sources: sources.map((entry, position) => (position === index ? { ...entry, sourceId: value } : entry)) })
                  }
                />
              </Field>
              <Field label="標題">
                <TextInput
                  value={text(source.title)}
                  readOnly={readOnly}
                  onChange={(value) =>
                    patchPayload({ sources: sources.map((entry, position) => (position === index ? { ...entry, title: value } : entry)) })
                  }
                />
              </Field>
              <Field label="URL">
                <TextInput
                  value={text(source.url)}
                  readOnly={readOnly}
                  onChange={(value) =>
                    patchPayload({ sources: sources.map((entry, position) => (position === index ? { ...entry, url: value } : entry)) })
                  }
                />
              </Field>
            </div>
            <Field label="定位">
              <TextInput
                value={text(source.locator)}
                readOnly={readOnly}
                onChange={(value) =>
                  patchPayload({ sources: sources.map((entry, position) => (position === index ? { ...entry, locator: value } : entry)) })
                }
              />
            </Field>
            {!readOnly ? (
              <button
                type="button"
                className="text-button danger"
                onClick={() => patchPayload({ sources: sources.filter((_, position) => position !== index) })}
              >
                刪除來源
              </button>
            ) : null}
          </div>
        ))}
      </section>

      <section className="form-section" aria-labelledby="form-clauses">
        <div className="form-section-head">
          <h4 id="form-clauses">條文</h4>
          {!readOnly ? (
            <button
              type="button"
              className="button-secondary inline-button"
              onClick={() =>
                patchPayload({
                  clauses: [
                    ...clauses,
                    { clauseId: `C-${clauses.length + 1}`, sourceId: text(sources[0]?.sourceId), text: '新條文', locator: '', reading: '' },
                  ],
                })
              }
            >
              新增條文
            </button>
          ) : null}
        </div>
        {clauses.map((clause, index) => (
          <div className="node-card" key={`${clause.clauseId ?? 'clause'}-${index}`}>
            <div className="field-row">
              <Field label="clauseId">
                <TextInput
                  value={text(clause.clauseId)}
                  readOnly={readOnly}
                  onChange={(value) =>
                    patchPayload({ clauses: clauses.map((entry, position) => (position === index ? { ...entry, clauseId: value } : entry)) })
                  }
                />
              </Field>
              <Field label="sourceId">
                <TextInput
                  value={text(clause.sourceId)}
                  readOnly={readOnly}
                  onChange={(value) =>
                    patchPayload({ clauses: clauses.map((entry, position) => (position === index ? { ...entry, sourceId: value } : entry)) })
                  }
                />
              </Field>
              <Field label="定位">
                <TextInput
                  value={text(clause.locator)}
                  readOnly={readOnly}
                  onChange={(value) =>
                    patchPayload({ clauses: clauses.map((entry, position) => (position === index ? { ...entry, locator: value } : entry)) })
                  }
                />
              </Field>
            </div>
            <Field label="原文">
              <textarea
                rows={3}
                value={text(clause.text)}
                readOnly={readOnly}
                onChange={(event) =>
                  patchPayload({ clauses: clauses.map((entry, position) => (position === index ? { ...entry, text: event.target.value } : entry)) })
                }
              />
            </Field>
            <Field label="白話說明">
              <TextInput
                value={text(clause.reading)}
                readOnly={readOnly}
                onChange={(value) =>
                  patchPayload({ clauses: clauses.map((entry, position) => (position === index ? { ...entry, reading: value } : entry)) })
                }
              />
            </Field>
            {!readOnly ? (
              <button
                type="button"
                className="text-button danger"
                onClick={() => patchPayload({ clauses: clauses.filter((_, position) => position !== index) })}
              >
                刪除條文
              </button>
            ) : null}
          </div>
        ))}
      </section>
    </div>
  )
}
