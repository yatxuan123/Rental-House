import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { RentalData } from '../types'
import { loadDemoSnapshot } from '../lib/demo'
import {
  RemoteConflictError,
  RemoteUnavailableError,
  createEncryptedRemote,
  loadEncryptedRemote,
  saveEncryptedRemote,
} from '../lib/sync'
import { buildSavePayload, clearDraft, loadDraft, saveDraft } from '../lib/drafts'
import { clearSession, loadSession, saveSession } from '../lib/session'
import { createLockState, applySaveResult, reduceLock } from './lockMachine'
import type { LockState } from './lockMachine'

export interface StoreValue {
  demo: RentalData | null
  demoError: string
  lock: LockState
  sessionId: number
  token: string
  canUnlock: boolean
  unlock: (passphrase: string) => Promise<void>
  bootstrap: (passphrase: string, data: RentalData, token: string) => Promise<BootstrapResult>
  lockNow: () => void
  update: (mutate: (data: RentalData) => RentalData) => void
  save: () => Promise<boolean>
  reload: () => Promise<void>
  setToken: (token: string) => void
  retryDemo: () => void
}

export interface BootstrapResult {
  ok: boolean
  message: string
}

const StoreContext = createContext<StoreValue | null>(null)

function isSecureEnough(): boolean {
  if (typeof window === 'undefined') return false
  if (window.isSecureContext) return true
  const host = window.location.hostname
  return host === 'localhost' || host === '127.0.0.1'
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [demo, setDemo] = useState<RentalData | null>(null)
  const [demoError, setDemoError] = useState('')
  const [lock, setLock] = useState<LockState>(createLockState)
  const [sessionId, setSessionId] = useState(0)
  const [token, setTokenState] = useState('')
  const [demoAttempt, setDemoAttempt] = useState(0)
  const passphraseRef = useRef('')
  const autoUnlockStartedRef = useRef(false)
  const sessionRef = useRef(0)
  const attemptRef = useRef(0)
  const tokenRef = useRef('')
  const editRevisionRef = useRef(0)
  // 草稿写入串行执行，避免旧的异步写入后完成、覆盖新草稿
  const draftQueueRef = useRef<Promise<void>>(Promise.resolve())
  const lockRef = useRef(lock)
  lockRef.current = lock
  tokenRef.current = token
  const canUnlock = useMemo(() => isSecureEnough(), [])

  const enqueueDraft = useCallback((task: () => Promise<void> | void) => {
    draftQueueRef.current = draftQueueRef.current.then(task).catch(() => {
      setLock((state) => ({ ...state, message: '草稿未落盘，关闭页面前请先保存到 GitHub' }))
    })
  }, [])

  useEffect(() => {
    let cancelled = false
    loadDemoSnapshot()
      .then((data) => {
        if (cancelled) return
        setDemo(data)
        setDemoError('')
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setDemoError(error instanceof Error ? error.message : '模拟数据读取失败')
      })
    return () => {
      cancelled = true
    }
  }, [demoAttempt])

  const unlock = useCallback(async (passphrase: string) => {
    const attempt = attemptRef.current + 1
    attemptRef.current = attempt
    const requestSeq = lockRef.current.requestSeq + 1
    // 本机存过 Token 就用它读取：带鉴权的 GitHub 配额高得多，不会轻易被匿名限流
    const savedToken = tokenRef.current || loadSession()?.token || ''
    setLock((current) => reduceLock(current, { type: 'UNLOCK_START' }))
    try {
      const remote = await loadEncryptedRemote(passphrase, { token: savedToken })
      // 期间可能已经锁定或有更新的解锁尝试，旧结果一律丢弃
      if (attemptRef.current !== attempt) return
      // 只有解密成功才把这串口令装进当前会话，失败的口令不能用于后续保存
      passphraseRef.current = passphrase
      tokenRef.current = savedToken
      setTokenState(savedToken)
      // 口令与 Token 一起保存在本机，刷新后自动恢复
      saveSession({ passphrase, token: savedToken })
      sessionRef.current += 1
      setSessionId(sessionRef.current)
      let data = remote.data
      let restoredDraft = false
      let draftConflict: { data: RentalData; sha: string } | null = null
      try {
        const draft = await loadDraft(passphrase)
        if (draft) {
          if (draft.sourceSha === remote.sha) {
            data = draft.data
            restoredDraft = true
          } else {
            // 基线不同说明草稿基于旧版本；不能静默丢弃或直接覆盖远端
            draftConflict = { data: draft.data, sha: draft.sourceSha }
          }
        }
      } catch {
        // 草稿不可读时继续使用远端数据
      }
      if (attemptRef.current !== attempt) return
      setLock((current) => {
        const unlocked = reduceLock(current, { type: 'UNLOCK_OK', data, sha: remote.sha, requestSeq })
        if (draftConflict) {
          if (unlocked.phase !== 'unlocked') return current
          return {
            ...unlocked,
            phase: 'conflict',
            data: draftConflict.data,
            sourceSha: draftConflict.sha,
            dirty: true,
            message: '本地草稿基于旧版本，远端已更新；确认放弃草稿前不会覆盖远端',
          }
        }
        return unlocked
      })
      if (restoredDraft) {
        setLock((current) => ({
          ...current,
          dirty: true,
          message: '已恢复本地草稿，尚未同步到 GitHub',
        }))
      }
    } catch (error) {
      // 只有网络/服务不可用才回退到本地草稿；口令错误或被篡改时保持锁定
      if (error instanceof RemoteUnavailableError) {
        try {
          const draft = await loadDraft(passphrase)
          if (draft && attemptRef.current === attempt) {
            passphraseRef.current = passphrase
            tokenRef.current = savedToken
            setTokenState(savedToken)
            saveSession({ passphrase, token: savedToken })
            sessionRef.current += 1
            setSessionId(sessionRef.current)
            setLock((current) =>
              reduceLock(current, {
                type: 'UNLOCK_OFFLINE',
                data: draft.data,
                sha: draft.sourceSha,
                requestSeq,
              }),
            )
            return
          }
        } catch {
          // 草稿也解不开，按解锁失败处理
        }
      }
      const message = error instanceof Error ? error.message : '解锁失败'
      if (attemptRef.current !== attempt) return
      // 任何回到锁定态的变化都换一个 sessionId，让私有页面和弹窗重新挂载
      passphraseRef.current = ''
      sessionRef.current += 1
      setSessionId(sessionRef.current)
      setLock((current) => reduceLock(current, { type: 'UNLOCK_FAIL', message, requestSeq }))
    }
  }, [])

  const bootstrap = useCallback(
    async (passphrase: string, data: RentalData, token: string): Promise<BootstrapResult> => {
      // 已解锁时不允许再创建，避免拿另一份数据覆盖当前会话的基线
      if (lockRef.current.data) return { ok: false, message: '当前已解锁，请先锁定再创建' }
      const attempt = attemptRef.current + 1
      attemptRef.current = attempt
      const requestSeq = lockRef.current.requestSeq + 1
      setLock((current) => reduceLock(current, { type: 'UNLOCK_START' }))
      try {
        const result = await createEncryptedRemote(passphrase, data, token)
        if (attemptRef.current !== attempt) return { ok: false, message: '创建已取消' }
        passphraseRef.current = passphrase
        tokenRef.current = token.trim()
        setTokenState(token.trim())
        saveSession({ passphrase, token: token.trim() })
        sessionRef.current += 1
        setSessionId(sessionRef.current)
        enqueueDraft(() => clearDraft())
        setLock((current) =>
          reduceLock(current, { type: 'UNLOCK_OK', data: result.data, sha: result.sha, requestSeq }),
        )
        return { ok: true, message: '' }
      } catch (error) {
        if (attemptRef.current !== attempt) return { ok: false, message: '创建已取消' }
        const message = error instanceof Error ? error.message : '创建失败'
        passphraseRef.current = ''
        sessionRef.current += 1
        setSessionId(sessionRef.current)
        setLock((current) => reduceLock(current, { type: 'UNLOCK_FAIL', message, requestSeq }))
        return { ok: false, message }
      }
    },
    [enqueueDraft],
  )

  const lockNow = useCallback(() => {
    passphraseRef.current = ''
    clearSession()
    sessionRef.current += 1
    setSessionId(sessionRef.current)
    // 作废所有在途解锁尝试
    attemptRef.current += 1
    tokenRef.current = ''
    setTokenState('')
    setLock((current) => reduceLock(current, { type: 'LOCK' }))
  }, [])

  const update = useCallback((mutate: (data: RentalData) => RentalData) => {
    setLock((current) => {
      if (!current.data) return current
      const next = { ...mutate(current.data), updatedAt: new Date().toISOString().slice(0, 10) }
      const nextState = reduceLock(current, { type: 'EDIT', data: next })
      if (nextState === current) return current
      editRevisionRef.current += 1
      if (passphraseRef.current) {
        const passphrase = passphraseRef.current
        const sourceSha = current.sourceSha
        enqueueDraft(() => saveDraft(passphrase, buildSavePayload(next, sourceSha)))
      }
      return nextState
    })
  }, [enqueueDraft])

  const save = useCallback(async (): Promise<boolean> => {
    const state = lockRef.current
    const session = sessionRef.current
    const passphrase = passphraseRef.current
    const revision = editRevisionRef.current
    if (!state.data || !passphrase) return false
    if (state.phase === 'conflict') {
      setLock((current) => ({ ...current, message: '存在版本冲突，请先读取最新或确认放弃草稿' }))
      return false
    }
    if (!tokenRef.current.trim()) {
      setLock((current) => ({ ...current, message: '请先配置 GitHub Token 再保存' }))
      return false
    }
    try {
      const result = await saveEncryptedRemote(passphrase, state.data, tokenRef.current, {
        expectedSha: state.sourceSha,
      })
      // 保存期间如果已经锁定或换了会话，结果不能写回页面
      if (session !== sessionRef.current) return false
      const saved = { ...state.data, version: result.version }
      const hasNewerEdits = editRevisionRef.current !== revision
      setLock((current) => applySaveResult(current, saved, result.sha, hasNewerEdits))
      // 只有把本次快照完整保存后才清草稿；保存期间的新编辑保留给下次恢复
      if (!hasNewerEdits) enqueueDraft(() => clearDraft())
      return true
    } catch (error) {
      if (session !== sessionRef.current) return false
      if (error instanceof RemoteConflictError) {
        // 前缀写进事件消息：后续非冲突错误沿用同一 phase 时不会被误标为冲突
        setLock((current) =>
          reduceLock(current, { type: 'CONFLICT', message: `保存冲突：${error.message}` }),
        )
        return false
      }
      const message = error instanceof Error ? error.message : '保存失败'
      setLock((current) => ({ ...current, message }))
      return false
    }
  }, [])

  const reload = useCallback(async () => {
    const passphrase = passphraseRef.current
    if (!passphrase) return
    const session = sessionRef.current
    const requestSeq = lockRef.current.requestSeq + 1
    setLock((current) => reduceLock(current, { type: 'UNLOCK_START' }))
    try {
      const remote = await loadEncryptedRemote(passphrase, {
        token: tokenRef.current || loadSession()?.token || '',
      })
      // 期间锁定或开了新会话时，旧结果与清草稿都不能再执行
      if (session !== sessionRef.current) return
      setLock((current) =>
        reduceLock(current, { type: 'UNLOCK_OK', data: remote.data, sha: remote.sha, requestSeq }),
      )
      enqueueDraft(() => clearDraft())
    } catch (error) {
      // 旧会话的失败不能清掉新会话刚装入的口令与 Token
      if (session !== sessionRef.current) return
      const message = error instanceof Error ? error.message : '读取失败'
      passphraseRef.current = ''
      tokenRef.current = ''
      setTokenState('')
      sessionRef.current += 1
      setSessionId(sessionRef.current)
      setLock((current) => reduceLock(current, { type: 'UNLOCK_FAIL', message, requestSeq }))
    }
  }, [enqueueDraft])

  const setToken = useCallback((next: string) => {
    tokenRef.current = next
    setTokenState(next)
    if (passphraseRef.current) {
      saveSession({ passphrase: passphraseRef.current, token: next })
    }
  }, [])

  // 刷新后自动恢复本机保存的口令与 Token；失败时保留，便于用户手动重新解锁
  useEffect(() => {
    if (autoUnlockStartedRef.current) return
    autoUnlockStartedRef.current = true
    const stored = loadSession()
    if (!stored) return
    // 先装回 Token，自动解锁的读取就会走带鉴权的请求
    tokenRef.current = stored.token
    setTokenState(stored.token)
    void unlock(stored.passphrase)
  }, [unlock])

  const retryDemo = useCallback(() => setDemoAttempt((n) => n + 1), [])

  const value = useMemo<StoreValue>(
    () => ({
      demo,
      demoError,
      lock,
      sessionId,
      token,
      canUnlock,
      unlock,
      bootstrap,
      lockNow,
      update,
      save,
      reload,
      setToken,
      retryDemo,
    }),
    [
      demo,
      demoError,
      lock,
      sessionId,
      token,
      canUnlock,
      unlock,
      bootstrap,
      lockNow,
      update,
      save,
      reload,
      setToken,
      retryDemo,
    ],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore 必须在 StoreProvider 内使用')
  return value
}
