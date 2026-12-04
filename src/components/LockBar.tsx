import { useEffect, useState } from 'react'
import { BootstrapDialog } from './BootstrapDialog'
import { ConfirmDialog } from './ConfirmDialog'
import { Modal } from './Modal'
import { useStore } from '../state/store'

export function LockBar() {
  const { lock, token, canUnlock, unlock, lockNow, save, reload, setToken } = useStore()
  const [passphrase, setPassphrase] = useState('')
  const [tokenOpen, setTokenOpen] = useState(false)
  const [draftToken, setDraftToken] = useState(token)
  const [confirmLockOpen, setConfirmLockOpen] = useState(false)
  const [confirmReloadOpen, setConfirmReloadOpen] = useState(false)
  const [bootstrapOpen, setBootstrapOpen] = useState(false)
  const [error, setError] = useState('')

  const unlocked = lock.data !== null

  // 锁定后关闭凭据与确认弹窗并丢弃草稿值，避免上一会话的输入留在组件状态里
  useEffect(() => {
    if (!unlocked) {
      setTokenOpen(false)
      setConfirmLockOpen(false)
      setConfirmReloadOpen(false)
      setBootstrapOpen(false)
      setDraftToken('')
      setPassphrase('')
    }
  }, [unlocked])

  const statusClass =
    lock.phase === 'locked-error'
      ? 'error'
      : lock.phase === 'unlocking'
        ? 'busy'
        : lock.dirty
          ? 'dirty'
          : 'ok'

  const submit = async () => {
    if (!passphrase.trim()) {
      setError('请输入解锁口令')
      return
    }
    setError('')
    await unlock(passphrase)
    setPassphrase('')
  }

  return (
    <div className={`sync-bar ${statusClass}`} role="status">
      <span className="sync-dot" aria-hidden="true" />
      <span className="sync-message">
        {lock.phase === 'demo' && '模拟数据 · 输入解锁口令后可查看真实房源'}
        {lock.phase === 'unlocking' && '正在读取并解密…'}
        {lock.phase === 'unlocked' && (lock.message || `已解锁 v${lock.data?.version ?? 0}`)}
        {lock.phase === 'offline' && (lock.message || '离线草稿，未核对远端')}
        {lock.phase === 'conflict' && lock.message}
        {lock.phase === 'locked-error' && lock.message}
      </span>

      {!unlocked ? (
        <span className="unlock-form">
          <input
            type="password"
            value={passphrase}
            autoComplete="off"
            placeholder="解锁口令"
            disabled={!canUnlock}
            aria-label="解锁口令"
            onChange={(event) => setPassphrase(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && lock.phase !== 'unlocking') void submit()
            }}
          />
          {lock.phase === 'unlocking' ? (
            <button type="button" className="button ghost compact-button" onClick={lockNow}>
              取消
            </button>
          ) : (
            <button
              type="button"
              className="button primary compact-button"
              disabled={!canUnlock}
              onClick={() => void submit()}
            >
              解锁
            </button>
          )}
          {lock.phase !== 'unlocking' && (
            <button
              type="button"
              className="text-button"
              disabled={!canUnlock}
              onClick={() => setBootstrapOpen(true)}
            >
              首次创建
            </button>
          )}
        </span>
      ) : (
        <span className="sync-actions">
          <button
            type="button"
            className="text-button"
            onClick={() => {
              if (lock.dirty || lock.phase === 'conflict') setConfirmReloadOpen(true)
              else void reload()
            }}
          >
            读取最新
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              // 不把已配置的 Token 回填到输入框，避免在界面上再次暴露
              setDraftToken('')
              setTokenOpen(true)
            }}
          >
            {token ? 'Token 已配置' : '配置 Token'}
          </button>
          <button
            type="button"
            className="text-button strong"
            disabled={!token.trim() || lock.phase === 'unlocking' || lock.phase === 'conflict'}
            onClick={() => void save()}
            title={
              lock.phase === 'conflict'
                ? '存在版本冲突，请先读取最新或确认放弃草稿'
                : token.trim()
                  ? undefined
                  : '需要先配置 GitHub Token'
            }
          >
            保存到 GitHub
          </button>
          <button
            type="button"
            className="text-button"
            title="锁定并清除本机记住的口令与 Token"
            onClick={() => {
              if (lock.dirty) setConfirmLockOpen(true)
              else lockNow()
            }}
          >
            锁定
          </button>
        </span>
      )}

      {!canUnlock && (
        <span className="hint warn-text">当前连接不是 HTTPS，浏览器不提供加密能力，请通过 HTTPS 访问后再解锁。</span>
      )}
      {error && <span className="hint warn-text">{error}</span>}

      {confirmLockOpen && (
        <ConfirmDialog
          title="锁定并退出？"
          message="当前有未保存的修改。草稿已加密保存在本机时，可用同一口令重新解锁恢复；未能落盘的修改会丢失。锁定还会清除本机记住的口令与 Token。"
          confirmLabel="锁定"
          onCancel={() => setConfirmLockOpen(false)}
          onConfirm={() => {
            setConfirmLockOpen(false)
            lockNow()
          }}
        />
      )}

      {confirmReloadOpen && (
        <ConfirmDialog
          title="放弃本地草稿并读取最新？"
          message="远端数据可能已被其他设备更新。继续会清掉本机的加密草稿，并载入远端的最新版本。"
          confirmLabel="放弃草稿并读取"
          onCancel={() => setConfirmReloadOpen(false)}
          onConfirm={() => {
            setConfirmReloadOpen(false)
            void reload()
          }}
        />
      )}

      {bootstrapOpen && <BootstrapDialog onClose={() => setBootstrapOpen(false)} />}

      {tokenOpen && (
        <Modal
          title="GitHub Token"
          onClose={() => {
            setTokenOpen(false)
            setDraftToken('')
          }}
          footer={
            <>
              <button type="button" className="button ghost" onClick={() => setTokenOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className="button danger"
                onClick={() => {
                  setToken('')
                  setDraftToken('')
                }}
              >
                清除 Token
              </button>
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  setToken(draftToken.trim())
                  setTokenOpen(false)
                }}
              >
                使用此 Token
              </button>
            </>
          }
        >
          <p className="hint">
            Token 会和解锁口令一起明文保存在本机 <code>localStorage</code>，刷新后自动恢复；点「锁定」或「清除
            Token」可移除。它只用于把加密后的数据写入
            <code> yatxuan123/Rental-House </code>
            的 <code>data/rental.enc.json</code>。建议使用仅授权该仓库 Contents 读写权限的 fine-grained
            Token。
          </p>
          <label className="field">
            <span>Personal Access Token</span>
            <input
              type="password"
              value={draftToken}
              autoComplete="off"
              placeholder="github_pat_..."
              onChange={(event) => setDraftToken(event.target.value)}
            />
          </label>
          <p className={`hint ${token ? 'ok-text' : ''}`}>
            {token ? '当前已配置 Token。' : '当前未配置 Token，可以浏览和本地修改，但不能保存。'}
          </p>
        </Modal>
      )}
    </div>
  )
}
