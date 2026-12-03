import type { FormEvent } from 'react'
import type { Priority, Requirement } from '../types'
import { PRIORITY_LABELS } from '../types'
import { Modal } from './Modal'
import { newId } from '../lib/query'

interface RequirementFormProps {
  requirement: Requirement | null
  defaultPriority: Priority
  onSave: (requirement: Requirement) => void
  onCancel: () => void
}

export function RequirementForm({ requirement, defaultPriority, onSave, onCancel }: RequirementFormProps) {
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const value = (key: string) => {
      const raw = form.get(key)
      return typeof raw === 'string' ? raw.trim() : ''
    }
    onSave({
      id: requirement?.id ?? newId('req'),
      priority: value('priority') as Priority,
      name: value('name') || '未命名条件',
      standard: value('standard'),
      verify: value('verify'),
      note: value('note'),
    })
  }

  return (
    <Modal title={requirement ? '编辑条件' : '新增条件'} onClose={onCancel}>
      <form className="form" onSubmit={handleSubmit}>
        <label className="field">
          <span>优先级</span>
          <select name="priority" defaultValue={requirement?.priority ?? defaultPriority}>
            {(Object.keys(PRIORITY_LABELS) as Priority[]).map((priority) => (
              <option key={priority} value={priority}>
                {PRIORITY_LABELS[priority]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>条件</span>
          <input name="name" defaultValue={requirement?.name ?? ''} required placeholder="如：蹲厕" />
        </label>
        <label className="field">
          <span>量化标准</span>
          <input
            name="standard"
            defaultValue={requirement?.standard ?? ''}
            placeholder="如：卫生间不小于 3㎡"
          />
        </label>
        <label className="field">
          <span>怎么核验</span>
          <input name="verify" defaultValue={requirement?.verify ?? ''} placeholder="看房时怎么确认" />
        </label>
        <label className="field">
          <span>备注</span>
          <textarea name="note" rows={2} defaultValue={requirement?.note ?? ''} />
        </label>
        <div className="form-actions">
          <button type="button" className="button ghost" onClick={onCancel}>
            取消
          </button>
          <button type="submit" className="button primary">
            保存
          </button>
        </div>
      </form>
    </Modal>
  )
}
