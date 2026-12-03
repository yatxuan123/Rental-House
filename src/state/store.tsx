import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { RentalData } from '../types'
import { loadLocalSnapshot, loadRemoteSnapshot, pickFresher, saveRemoteSnapshot } from '../lib/remote'
import { clearDraft, loadDraft, loadToken, saveDraft, saveToken } from '../lib/storage'

export type SyncStatus = 'loading' | 'ready' | 'saving' | 'error'

export interface SyncState {
  status: SyncStatus
  message: string
  dirty: boolean
  source: 'local' | 'remote' | 'draft'
}

interface StoreValue {
  data: RentalData | null
  sync: SyncState
  token: string
  update: (mutate: (data: RentalData) => RentalData) => void
  save: () => Promise<boolean>
  reloadRemote: () => Promise<void>
  setToken: (token: string) => void
  retryLoad: () => void
}

const StoreContext = createContext<StoreValue | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<RentalData | null>(null)
  const [token, setTokenState] = useState<string>(() => loadToken())
  const [sync, setSync] = useState<SyncState>({
    status: 'loading',
    message: '正在读取数据',
    dirty: false,
    source: 'local',
  })
  const [loadAttempt, setLoadAttempt] = useState(0)
  const tokenRef = useRef(token)
  tokenRef.current = token

  useEffect(() => {
    let cancelled = false
    async function load() {
      setSync({ status: 'loading', message: '正在读取数据', dirty: false, source: 'local' })
      let local: RentalData
      try {
        local = await loadLocalSnapshot()
      } catch (error) {
        if (cancelled) return
        setSync({
          status: 'error',
          message: error instanceof Error ? error.message : '本地数据读取失败',
          dirty: false,
          source: 'local',
        })
        return
      }
      if (cancelled) return

      let chosen = local
      let source: SyncState['source'] = 'local'
      let message = `已载入构建快照 v${local.version}`

      try {
        const remote = await loadRemoteSnapshot(undefined, fetch, tokenRef.current)
        const fresher = pickFresher(local, remote.data)
        if (fresher !== local) {
          chosen = fresher
          source = 'remote'
          message = `已载入 GitHub 实时数据 v${fresher.version}`
        } else {
          message = `GitHub 数据不新于本地快照，继续使用 v${local.version}`
        }
      } catch (error) {
        message = `GitHub 读取失败，使用构建快照：${error instanceof Error ? error.message : '未知错误'}`
      }
      if (cancelled) return

      const draft = loadDraft()
      let dirty = false
      if (draft && draft.version >= chosen.version) {
        chosen = draft
        source = 'draft'
        dirty = true
        message = `已恢复本地草稿 v${draft.version}，尚未同步到 GitHub`
      }

      setData(chosen)
      setSync({ status: 'ready', message, dirty, source })
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [loadAttempt])

  const update = useCallback((mutate: (data: RentalData) => RentalData) => {
    setData((prev) => {
      if (!prev) return prev
      const next = { ...mutate(prev), updatedAt: new Date().toISOString().slice(0, 10) }
      saveDraft(next)
      setSync((current) => ({ ...current, dirty: true, message: '有未保存的修改' }))
      return next
    })
  }, [])

  const save = useCallback(async (): Promise<boolean> => {
    if (!data) return false
    if (!tokenRef.current.trim()) {
      setSync((current) => ({ ...current, status: 'error', message: '请先配置 GitHub Token 再保存' }))
      return false
    }
    setSync((current) => ({ ...current, status: 'saving', message: '正在保存到 GitHub' }))
    try {
      const result = await saveRemoteSnapshot(data, tokenRef.current, {
        expectedVersion: data.version,
      })
      const saved = { ...data, version: result.version, updatedAt: new Date().toISOString().slice(0, 10) }
      setData(saved)
      clearDraft()
      setSync({
        status: 'ready',
        message: `已保存到 GitHub v${result.version}`,
        dirty: false,
        source: 'remote',
      })
      return true
    } catch (error) {
      setSync((current) => ({
        ...current,
        status: 'error',
        message: error instanceof Error ? error.message : '保存失败',
      }))
      return false
    }
  }, [data])

  const reloadRemote = useCallback(async () => {
    setSync((current) => ({ ...current, status: 'loading', message: '正在读取 GitHub 最新数据' }))
    try {
      const remote = await loadRemoteSnapshot(undefined, fetch, tokenRef.current)
      setData(remote.data)
      clearDraft()
      setSync({
        status: 'ready',
        message: `已读取 GitHub 数据 v${remote.data.version}`,
        dirty: false,
        source: 'remote',
      })
    } catch (error) {
      setSync((current) => ({
        ...current,
        status: 'error',
        message: error instanceof Error ? error.message : '读取失败',
      }))
    }
  }, [])

  const setToken = useCallback((next: string) => {
    tokenRef.current = next
    setTokenState(next)
    saveToken(next)
    setSync((current) => ({
      ...current,
      status: 'ready',
      message: next.trim() ? 'GitHub Token 已保存' : 'GitHub Token 已清除',
    }))
  }, [])

  const retryLoad = useCallback(() => setLoadAttempt((n) => n + 1), [])

  const value = useMemo(
    () => ({ data, sync, token, update, save, reloadRemote, setToken, retryLoad }),
    [data, sync, token, update, save, reloadRemote, setToken, retryLoad],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore 必须在 StoreProvider 内使用')
  return value
}
