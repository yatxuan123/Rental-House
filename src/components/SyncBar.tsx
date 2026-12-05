import { useState } from 'react'
import { ConfirmDialog } from './ConfirmDialog'
import { Modal } from './Modal'
import { useStore } from '../state/store'

export function SyncBar() {
  const { data, loading, error, dirty, message, token, save, reload, setToken } = useStore()
  const [tokenOpen, setTokenOpen] = useState(false)
  const [draftToken, setDraftToken] = useState('')
  const [confirmReloadOpen, setConfirmReloadOpen] = useState(false)

  const statusClass = error ? 'error' : loading ? 'busy' : dirty ? 'dirty' : 'ok'
  const statusText = loading
    ? '正在读取房源数据…'
    : error || message || (data ? `已载入 v${data.version} · ${data.listings.length} 套` : '暂无数据')

  return (
    <div className={`sync-bar ${statusClass}`} role="status">
      <span className="sync-dot" aria-hidden="true" />
      <span className="sync-message">{statusText}</span>

      <span className="sync-actions">
        <button
          type="button"
          className="text-button"
          disabled={loading}
          onClick={() => {
            if (dirty) setConfirmReloadOpen(true)
            else void reload()
          }}
        >
          读取最新
        </button>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setDraftToken('')
            setTokenOpen(true)
          }}
        >
          {token ? 'Token 已配置' : '配置 Token'}
        </button>
        <button
          type="button"
          className="text-button strong"
          disabled={!token.trim() || loading || !data}
          title={!token.trim() ? '需要先配置 GitHub Token' : undefined}
          onClick={() => void save()}
        >
          保存到 GitHub
        </button>
      </span>

      {confirmReloadOpen && (
        <ConfirmDialog
          title="放弃本地修改并读取最新？"
          message="远端数据可能已被其他设备更新。继续会丢弃当前未保存的修改，并载入远端最新版本。"
          confirmLabel="放弃修改并读取"
          onCancel={() => setConfirmReloadOpen(false)}
          onConfirm={() => {
            setConfirmReloadOpen(false)
            void reload()
          }}
        />
      )}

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
                  setToken(draftToken)
                  setTokenOpen(false)
                }}
              >
                使用此 Token
              </button>
            </>
          }
        >
          <p className="hint">
            Token 只保存在本机 <code>localStorage</code>，用于把明文 <code>data/rental.json</code> 直接写入
            <code> yatxuan123/Rental-House </code>。建议使用仅授权该仓库 Contents 读写权限的 fine-grained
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
            {token ? '当前已配置 Token。' : '当前未配置 Token，可以浏览和编辑，但不能保存。'}
          </p>
        </Modal>
      )}
    </div>
  )
}
