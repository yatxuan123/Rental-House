import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { RentalData } from '../types'
import { loadDemoSnapshot } from '../lib/demo'
import {
  RemoteConflictError,
  RemoteUnavailableError,
  loadEncryptedRemote,
  saveEncryptedRemote,
} from '../lib/sync'
import { buildSavePayload, clearDraft, loadDraft, saveDraft, shouldUseDraft } from '../lib/drafts'
import { createLockState, reduceLock } from './lockMachine'
import type { LockState } from './lockMachine'

export interface StoreValue {
  demo: RentalData | null
  demoError: string
  lock: LockState
  sessionId: number
  token: string
  canUnlock: boolean
  unlock: (passphrase: string) => Promise<void>
  lockNow: () => void
  update: (mutate: (data: RentalData) => RentalData) => void
  save: () => Promise<boolean>
  reload: () => Promise<void>
  setToken: (token: string) => void
  retryDemo: () => void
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
  const sessionRef = useRef(0)
  const attemptRef = useRef(0)
  const tokenRef = useRef('')
  const lockRef = useRef(lock)
  lockRef.current = lock
  tokenRef.current = token
  const canUnlock = useMemo(() => isSecureEnough(), [])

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
    setLock((current) => reduceLock(current, { type: 'UNLOCK_START' }))
    try {
      const remote = await loadEncryptedRemote(passphrase)
      // 期间可能已经锁定或有更新的解锁尝试，旧结果一律丢弃
      if (attemptRef.current !== attempt) return
      // 只有解密成功才把这串口令装进当前会话，失败的口令不能用于后续保存
      passphraseRef.current = passphrase
      sessionRef.current += 1
      setSessionId(sessionRef.current)
      let data = remote.data
      let restoredDraft = false
      try {
        const draft = await loadDraft(passphrase)
        if (draft && shouldUseDraft(draft, remote.data.version) && draft.sourceSha === remote.sha) {
          data = draft.data
          restoredDraft = true
        }
      } catch {
        // 草稿不可读时继续使用远端数据
      }
      if (attemptRef.current !== attempt) return
      setLock((current) => reduceLock(current, { type: 'UNLOCK_OK', data, sha: remote.sha, requestSeq }))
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

  const lockNow = useCallback(() => {
    passphraseRef.current = ''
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
      if (passphraseRef.current) {
        saveDraft(passphraseRef.current, buildSavePayload(next, current.sourceSha)).catch(() => {
          setLock((state) => ({ ...state, message: '草稿未落盘，关闭页面前请先保存到 GitHub' }))
        })
      }
      return nextState
    })
  }, [])

  const save = useCallback(async (): Promise<boolean> => {
    const state = lockRef.current
    const session = sessionRef.current
    const passphrase = passphraseRef.current
    if (!state.data || !passphrase) return false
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
      setLock((current) => reduceLock(current, { type: 'SAVED', data: saved, sha: result.sha }))
      clearDraft()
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
    const requestSeq = lockRef.current.requestSeq + 1
    setLock((current) => reduceLock(current, { type: 'UNLOCK_START' }))
    try {
      const remote = await loadEncryptedRemote(passphrase)
      setLock((current) =>
        reduceLock(current, { type: 'UNLOCK_OK', data: remote.data, sha: remote.sha, requestSeq }),
      )
      clearDraft()
    } catch (error) {
      const message = error instanceof Error ? error.message : '读取失败'
      passphraseRef.current = ''
      sessionRef.current += 1
      setSessionId(sessionRef.current)
      setLock((current) => reduceLock(current, { type: 'UNLOCK_FAIL', message, requestSeq }))
    }
  }, [])

  const setToken = useCallback((next: string) => {
    tokenRef.current = next
    setTokenState(next)
  }, [])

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
