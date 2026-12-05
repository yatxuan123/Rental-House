export const TOKEN_KEY = 'rental-token-v1'
const LEGACY_SESSION_KEY = 'rental-session-v1'
const LEGACY_DRAFT_KEY = 'rental-draft-v2'

function defaultStorage(): Storage {
  return window.localStorage
}

// 兼容旧版本：从口令会话里取出 Token 后迁移，口令与加密草稿一并丢弃
function migrateLegacySession(storage: Storage): string {
  try {
    const raw = storage.getItem(LEGACY_SESSION_KEY)
    storage.removeItem(LEGACY_DRAFT_KEY)
    if (!raw) return ''
    const parsed = JSON.parse(raw) as { token?: unknown }
    storage.removeItem(LEGACY_SESSION_KEY)
    return typeof parsed.token === 'string' ? parsed.token : ''
  } catch {
    return ''
  }
}

export function loadToken(storage: Storage = defaultStorage()): string {
  try {
    storage.removeItem(LEGACY_DRAFT_KEY)
    const current = storage.getItem(TOKEN_KEY)
    if (current !== null) return current
    const migrated = migrateLegacySession(storage)
    if (migrated) storage.setItem(TOKEN_KEY, migrated)
    return migrated
  } catch {
    return ''
  }
}

export function saveToken(token: string, storage: Storage = defaultStorage()): void {
  try {
    const trimmed = token.trim()
    if (trimmed) storage.setItem(TOKEN_KEY, trimmed)
    else storage.removeItem(TOKEN_KEY)
  } catch {
    // 存储不可用或已满时保持内存态即可
  }
}

export function clearToken(storage: Storage = defaultStorage()): void {
  try {
    storage.removeItem(TOKEN_KEY)
  } catch {
    // 存储被禁用时无需处理
  }
}
