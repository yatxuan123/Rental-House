import { useRef, useState } from 'react'
import { Modal } from './Modal'
import { confirmPassphrase, parseBootstrapFile } from '../lib/bootstrap'
import { useStore } from '../state/store'

export function BootstrapDialog({ onClose }: { onClose: () => void }) {
  const { bootstrap } = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const [passphrase, setPassphrase] = useState('')
  const [confirm, setConfirm] = useState('')
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const close = () => {
    if (busy) return
    setPassphrase('')
    setConfirm('')
    setToken('')
    setError('')
    onClose()
  }

  const submit = async () => {
    setError('')
    const file = fileRef.current?.files?.[0]
    if (!file) {
      setError('请选择要加密的 JSON 文件')
      return
    }
    if (!token.trim()) {
      setError('请输入 GitHub Token')
      return
    }
    let normalized: string
    try {
      normalized = confirmPassphrase(passphrase, confirm)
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
    setBusy(true)
    const result = await bootstrap(normalized, data, token)
    setBusy(false)
    if (result.ok) {
      setPassphrase('')
      setConfirm('')
      setToken('')
      onClose()
    } else {
      setError(result.message)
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
          type="password"
          value={passphrase}
          autoComplete="off"
          disabled={busy}
          placeholder="全部空白会被去掉，不足 32 个字符自动补 0"
          onChange={(event) => setPassphrase(event.target.value)}
        />
      </label>
      <label className="field">
        <span>再输入一次口令</span>
        <input
          type="password"
          value={confirm}
          autoComplete="off"
          disabled={busy}
          onChange={(event) => setConfirm(event.target.value)}
        />
      </label>
      <label className="field">
        <span>GitHub Token</span>
        <input
          type="password"
          value={token}
          autoComplete="off"
          disabled={busy}
          placeholder="github_pat_..."
          onChange={(event) => setToken(event.target.value)}
        />
      </label>
      <p className="hint warn-text">
        口令丢失后旧数据无法恢复，也没有找回入口。Token 只用于这次创建，保存在本页内存中，锁定后需要重新输入。
      </p>
      {error && <p className="hint warn-text">{error}</p>}
    </Modal>
  )
}
