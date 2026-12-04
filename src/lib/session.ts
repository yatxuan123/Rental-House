export const SESSION_KEY = 'rental-session-v1'

const SESSION_VERSION = 1

export interface StoredSession {
  passphrase: string
  token: string
}

interface SessionEnvelope extends StoredSession {
  version: number
  savedAt: string
}

function defaultStorage(): Storage {
  return window.localStorage
}

export function saveSession(
  session: StoredSession,
  storage: Storage = defaultStorage(),
): void {
  const payload: SessionEnvelope = {
    version: SESSION_VERSION,
    passphrase: session.passphrase,
    token: session.token,
    savedAt: new Date().toISOString(),
  }
  try {
    storage.setItem(SESSION_KEY, JSON.stringify(payload))
  } catch {
    // 存储不可用或已满时保持内存态即可
  }
}

export function loadSession(storage: Storage = defaultStorage()): StoredSession | null {
  let raw: string | null
  try {
    raw = storage.getItem(SESSION_KEY)
  } catch {
    return null
  }
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<SessionEnvelope>
    if (parsed.version !== SESSION_VERSION) return null
    if (typeof parsed.passphrase !== 'string' || parsed.passphrase.length === 0) return null
    if (typeof parsed.token !== 'string') return null
    return { passphrase: parsed.passphrase, token: parsed.token }
  } catch {
    return null
  }
}

export function clearSession(storage: Storage = defaultStorage()): void {
  try {
    storage.removeItem(SESSION_KEY)
  } catch {
    // 存储被禁用时无需处理
  }
}
