import { useRef, useState } from 'react'
import { Modal } from './Modal'
import { confirmPassphrase, parseBootstrapFile } from '../lib/bootstrap'
import { useStore } from '../state/store'

export function BootstrapDialog({ onClose }: { onClose: () => void }) {
  const { bootstrap } = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const passRef = useRef<HTMLInputElement>(null)
  const confirmRef = useRef<HTMLInputElement>(null)
  const tokenRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)

  const clearSecrets = () => {
    for (const ref of [passRef, confirmRef, tokenRef]) {
      if (ref.current) ref.current.value = ''
    }
  }

  const close = () => {
    if (busyRef.current) return
    clearSecrets()
    setError('')
    onClose()
  }

  const submit = async () => {
    // 读文件与提交都算一次进行中的操作；用 ref 同步互斥，双击不会并发创建
    if (busyRef.current) return
    busyRef.current = true
    setError('')
    setBusy(true)
    try {
      const file = fileRef.current?.files?.[0]
      if (!file) {
        setError('请选择要加密的 JSON 文件')
        return
      }
      const token = tokenRef.current?.value ?? ''
      if (!token.trim()) {
        setError('请输入 GitHub Token')
        return
      }
      let normalized: string
      try {
        normalized = confirmPassphrase(passRef.current?.value ?? '', confirmRef.current?.value ?? '')
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : '口令无效')
        return
      }
      let text: string
      try {
        text = await file.text()
      } catch {
        setError('无法读取所选文件')
        return
      }
      let data
      try {
        data = parseBootstrapFile(text)
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : '文件格式无效')
        return
      }
      const result = await bootstrap(normalized, data, token)
      if (result.ok) {
        clearSecrets()
        onClose()
      } else {
        setError(result.message)
      }
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <Modal
      title="首次创建加密数据"
      onClose={close}
      wide
      footer={
        <>
          <button type="button" className="button ghost" onClick={close} disabled={busy}>
            取消
          </button>
          <button type="button" className="button primary" onClick={() => void submit()} disabled={busy}>
            {busy ? '正在创建…' : '加密并创建'}
          </button>
        </>
      }
    >
      <p className="hint">
        只有远端还没有 <code>data/rental.enc.json</code> 时才会创建；已有数据会被拒绝，不会覆盖。文件只在本机浏览器内读取并加密。
      </p>
      <label className="field">
        <span>本地数据文件（JSON）</span>
        <input ref={fileRef} type="file" accept="application/json,.json" disabled={busy} />
      </label>
      <label className="field">
        <span>解锁口令</span>
        <input
          ref={passRef}
          type="password"
          autoComplete="off"
          disabled={busy}
          placeholder="全部空白会被去掉，不足 32 个字符自动补 0"
        />
      </label>
      <label className="field">
        <span>再输入一次口令</span>
        <input ref={confirmRef} type="password" autoComplete="off" disabled={busy} />
      </label>
      <label className="field">
        <span>GitHub Token</span>
        <input
          ref={tokenRef}
          type="password"
          autoComplete="off"
          disabled={busy}
          placeholder="github_pat_..."
        />
      </label>
      <p className="hint warn-text">
        口令丢失后旧数据无法恢复，也没有找回入口。Token 只用于这次创建，保存在本页内存中，锁定后需要重新输入。
      </p>
      {error && <p className="hint warn-text">{error}</p>}
    </Modal>
  )
}
