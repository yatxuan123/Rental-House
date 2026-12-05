import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { RentalData } from '../types'
import { loadDemoSnapshot } from '../lib/demo'
import { RemoteConflictError, loadRemote, saveRemote } from '../lib/sync'
import { loadToken, saveToken } from '../lib/session'

export interface StoreValue {
  data: RentalData | null
  loading: boolean
  error: string
  dirty: boolean
  message: string
  token: string
  update: (mutate: (data: RentalData) => RentalData) => void
  save: () => Promise<boolean>
  reload: () => Promise<void>
  setToken: (token: string) => void
  retry: () => void
}

const StoreContext = createContext<StoreValue | null>(null)

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<RentalData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [dirty, setDirty] = useState(false)
  const [message, setMessage] = useState('')
  const [token, setTokenState] = useState(() => loadToken())
  const [attempt, setAttempt] = useState(0)

  const dataRef = useRef(data)
  dataRef.current = data
  const tokenRef = useRef(token)
  tokenRef.current = token
  const shaRef = useRef('')
  const revisionRef = useRef(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    setMessage('')
    loadRemote({ token: tokenRef.current })
      .then((remote) => {
        if (cancelled) return
        shaRef.current = remote.sha
        dataRef.current = remote.data
        revisionRef.current += 1
        setData(remote.data)
        setDirty(false)
      })
      .catch(async (reason: unknown) => {
        if (cancelled) return
        const text = reason instanceof Error ? reason.message : '读取失败'
        try {
          const demo = await loadDemoSnapshot()
          if (cancelled) return
          dataRef.current = demo
          setData(demo)
          setError(`${text}，当前显示模拟数据`)
        } catch {
          if (cancelled) return
          setData(null)
          setError(text)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [attempt])

  const update = useCallback((mutate: (data: RentalData) => RentalData) => {
    const current = dataRef.current
    if (!current) return
    const next = { ...mutate(current), updatedAt: today() }
    dataRef.current = next
    revisionRef.current += 1
    setData(next)
    setDirty(true)
    setMessage('')
  }, [])

  const save = useCallback(async (): Promise<boolean> => {
    const current = dataRef.current
    if (!current) return false
    setError('')
    if (!tokenRef.current.trim()) {
      setMessage('请先配置 GitHub Token 再保存')
      return false
    }
    if (!shaRef.current) {
      setMessage('尚未与远端建立基线，请先读取最新再保存')
      return false
    }
    const revision = revisionRef.current
    setMessage('正在保存…')
    try {
      const result = await saveRemote(current, tokenRef.current, {
        expectedSha: shaRef.current,
      })
      shaRef.current = result.sha
      const hasNewerEdits = revisionRef.current !== revision
      const latest = dataRef.current ?? current
      const next = { ...latest, version: result.version }
      dataRef.current = next
      setData(next)
      setDirty(hasNewerEdits)
      setMessage(
        hasNewerEdits
          ? `已保存 v${result.version}，当前还有未保存的修改`
          : `已保存到 GitHub v${result.version}`,
      )
      return true
    } catch (reason) {
      const text = reason instanceof Error ? reason.message : '保存失败'
      setMessage(reason instanceof RemoteConflictError ? `保存冲突：${text}` : text)
      return false
    }
  }, [])

  const reload = useCallback(async () => {
    setLoading(true)
    setMessage('')
    setError('')
    try {
      const remote = await loadRemote({ token: tokenRef.current })
      shaRef.current = remote.sha
      dataRef.current = remote.data
      revisionRef.current += 1
      setData(remote.data)
      setDirty(false)
      setMessage(`已读取最新 v${remote.data.version}`)
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : '读取失败')
    } finally {
      setLoading(false)
    }
  }, [])

  const setToken = useCallback((next: string) => {
    const trimmed = next.trim()
    tokenRef.current = trimmed
    setTokenState(trimmed)
    saveToken(trimmed)
  }, [])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])

  useEffect(() => {
    if (!dirty) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  const value = useMemo<StoreValue>(
    () => ({ data, loading, error, dirty, message, token, update, save, reload, setToken, retry }),
    [data, loading, error, dirty, message, token, update, save, reload, setToken, retry],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore 必须在 StoreProvider 内使用')
  return value
}
