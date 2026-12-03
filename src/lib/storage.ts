import type { RentalData } from '../types'

const TOKEN_KEY = 'rental-github-token'
const DRAFT_KEY = 'rental-draft-v1'

export function loadToken(storage: Storage = window.localStorage): string {
  return storage.getItem(TOKEN_KEY) ?? ''
}

export function saveToken(token: string, storage: Storage = window.localStorage): void {
  if (token) storage.setItem(TOKEN_KEY, token)
  else storage.removeItem(TOKEN_KEY)
}

export function loadDraft(storage: Storage = window.localStorage): RentalData | null {
  try {
    const raw = storage.getItem(DRAFT_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    return parsed as RentalData
  } catch {
    return null
  }
}

export function saveDraft(data: RentalData, storage: Storage = window.localStorage): void {
  try {
    storage.setItem(DRAFT_KEY, JSON.stringify(data))
  } catch {
    // 存储被禁用时仍保留内存状态
  }
}

export function clearDraft(storage: Storage = window.localStorage): void {
  try {
    storage.removeItem(DRAFT_KEY)
  } catch {
    // 忽略
  }
}
