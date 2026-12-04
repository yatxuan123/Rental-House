import { useMemo, useState } from 'react'
import type { Priority, Requirement } from '../types'
import { PRIORITY_TITLES } from '../types'
import { requirementsByPriority } from '../lib/query'
import { useStore } from '../state/store'
import { RequirementForm } from '../components/RequirementForm'
import { ConfirmDialog } from '../components/ConfirmDialog'

const CALL_SCRIPT = `你好，我在网上看到【小区名】的两房，想确认几件事：
1. 卫生间是蹲便器还是马桶？能拍张卫生间照片吗？
2. 是管道天然气还是瓶装液化气？能开户吗？
3. 阳台在客厅还是厨房那一侧？厨房门是不是直通阳台？
4. 卫生间大概几个平方？蹲位会不会顶墙？
5. 到地铁站走路几分钟？楼间距大概多少？
6. 押几付几、租期多久、家电坏了谁修？`

const PRIORITY_HINT: Record<Priority, string> = {
  P0: '不满足就直接放弃',
  P1: '尽量满足，可小幅让步',
  P2: '可以妥协或入住后改造',
  P3: '签约前必须逐条确认',
}

export function RequirementsPage() {
  const { demo, lock, update } = useStore()
  const data = lock.data ?? demo
  const readOnly = lock.data === null
  const [editing, setEditing] = useState<Requirement | null>(null)
  const [creating, setCreating] = useState<Priority | null>(null)
  const [deleting, setDeleting] = useState<Requirement | null>(null)
  const [copied, setCopied] = useState(false)

  const groups = useMemo(() => (data ? requirementsByPriority(data) : null), [data])
  if (!data || !groups) return null

  const saveRequirement = (requirement: Requirement) => {
    update((current) => {
      const exists = current.requirements.some((req) => req.id === requirement.id)
      return {
        ...current,
        requirements: exists
          ? current.requirements.map((req) => (req.id === requirement.id ? requirement : req))
          : [...current.requirements, requirement],
      }
    })
    setEditing(null)
    setCreating(null)
  }

  const removeRequirement = (requirement: Requirement) => {
    update((current) => ({
      ...current,
      requirements: current.requirements.filter((req) => req.id !== requirement.id),
      listings: current.listings.map((listing) => ({
        ...listing,
        checks: listing.checks.filter((check) => check.requirementId !== requirement.id),
      })),
    }))
    setDeleting(null)
  }

  const copyScript = async () => {
    try {
      await navigator.clipboard.writeText(CALL_SCRIPT)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="page requirements-page">
      <section className="brief">
        <p className="brief-kicker">找房目标</p>
        <h2>{data.meta.target}</h2>
        <p className="brief-line">
          预算 <strong>≤{data.meta.budgetMax} 元/月</strong>
          <span aria-hidden="true">·</span>
          {data.meta.occupants || '整租'}
          <span aria-hidden="true">·</span>
          门到门通勤 <strong>≤{data.meta.commuteLimitMinutes} 分钟</strong>
        </p>
        {data.meta.commuteNote && <p className="brief-note">{data.meta.commuteNote}</p>}
      </section>

      {(Object.keys(PRIORITY_TITLES) as Priority[]).map((priority) => {
        const items = groups.get(priority) ?? []
        if (items.length === 0) return null
        return (
          <section className={`req-group req-group-${priority}`} key={priority}>
            <header className="group-head">
              <h3>
                <span className={`pri pri-${priority}`}>{priority}</span>
                {PRIORITY_TITLES[priority]}
              </h3>
              <div className="group-tools">
                <span className="group-hint">{PRIORITY_HINT[priority]}</span>
                {!readOnly && (
                  <button type="button" className="text-button" onClick={() => setCreating(priority)}>
                    添加
                  </button>
                )}
              </div>
            </header>
            <ul className="req-list">
              {items.map((req) => (
                <li className="req-row" key={req.id}>
                  <div className="req-main">
                    <h4>{req.name}</h4>
                    {req.standard && <p className="req-standard">{req.standard}</p>}
                    {req.verify && <p className="req-verify">核验：{req.verify}</p>}
                    {req.note && <p className="req-note">{req.note}</p>}
                  </div>
                  {!readOnly && (
                    <div className="req-actions">
                      <button type="button" className="text-button" onClick={() => setEditing(req)}>
                        编辑
                      </button>
                      <button
                        type="button"
                        className="text-button danger-text"
                        onClick={() => setDeleting(req)}
                      >
                        删除
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )
      })}

      <section className="script-block">
        <header className="group-head">
          <h3>看房电话话术</h3>
          <button type="button" className="text-button strong" onClick={() => void copyScript()}>
            {copied ? '已复制' : '复制话术'}
          </button>
        </header>
        <pre className="script">{CALL_SCRIPT}</pre>
      </section>

      {editing && (
        <RequirementForm
          requirement={editing}
          defaultPriority={editing.priority}
          onSave={saveRequirement}
          onCancel={() => setEditing(null)}
        />
      )}
      {creating && (
        <RequirementForm
          requirement={null}
          defaultPriority={creating}
          onSave={saveRequirement}
          onCancel={() => setCreating(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="删除条件"
          message={`删除「${deleting.name}」后，所有房源上对应的核对记录也会一起删除。`}
          onConfirm={() => removeRequirement(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  )
}
