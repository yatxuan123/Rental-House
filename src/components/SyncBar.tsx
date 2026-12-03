import { useState } from 'react'
import { Modal } from './Modal'
import { useStore } from '../state/store'

export function SyncBar() {
  const { sync, token, save, reloadRemote, setToken } = useStore()
  const [tokenOpen, setTokenOpen] = useState(false)
  const [draftToken, setDraftToken] = useState(token)

  const statusClass =
    sync.status === 'error' ? 'error' : sync.dirty ? 'dirty' : sync.status === 'saving' || sync.status === 'loading' ? 'busy' : 'ok'

  return (
    <div className={`sync-bar ${statusClass}`} role="status">
      <span className="sync-dot" aria-hidden="true" />
      <span className="sync-message">
        {sync.message}
        {sync.dirty ? '，保存后其他设备才能看到' : ''}
      </span>
      <span className="sync-actions">
        <button type="button" className="text-button" onClick={() => void reloadRemote()}>
          读取最新
        </button>
        <button type="button" className="text-button" onClick={() => setTokenOpen(true)}>
          {token ? 'Token 已配置' : '配置 Token'}
        </button>
        <button
          type="button"
          className="text-button strong"
          onClick={() => void save()}
          disabled={sync.status === 'saving'}
        >
          {sync.status === 'saving' ? '保存中…' : '保存到 GitHub'}
        </button>
      </span>

      {tokenOpen && (
        <Modal
          title="GitHub Token"
          onClose={() => setTokenOpen(false)}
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
                保存 Token
              </button>
            </>
          }
        >
          <p className="hint">
            Token 只保存在这台浏览器的 localStorage 中，用于写入
            <code> yatxuan123/Rental-House </code>
            的 <code>data/rental.json</code>。建议创建一个只带该仓库 Contents 读写权限的 fine-grained
            Token，用完可以在这里清除。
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
            {token ? '当前已配置 Token。' : '当前未配置 Token，只能浏览和本地修改。'}
          </p>
        </Modal>
      )}
    </div>
  )
}
