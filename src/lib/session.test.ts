import { describe, expect, it } from 'vitest'
import { SESSION_KEY, clearSession, loadSession, saveSession } from './session'

function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => Array.from(map.keys())[index] ?? null,
    removeItem: (key) => {
      map.delete(key)
    },
    setItem: (key, value) => {
      map.set(key, value)
    },
  }
}

describe('本机会话存储', () => {
  it('保存后可原样读回口令与 Token', () => {
    const storage = memoryStorage()
    saveSession({ passphrase: 'demo-passphrase', token: 'github_pat_x' }, storage)
    expect(loadSession(storage)).toEqual({ passphrase: 'demo-passphrase', token: 'github_pat_x' })
  })

  it('Token 为空也允许保存', () => {
    const storage = memoryStorage()
    saveSession({ passphrase: 'demo-passphrase', token: '' }, storage)
    expect(loadSession(storage)).toEqual({ passphrase: 'demo-passphrase', token: '' })
  })

  it('清除后不再返回会话', () => {
    const storage = memoryStorage()
    saveSession({ passphrase: 'demo-passphrase', token: 'x' }, storage)
    clearSession(storage)
    expect(loadSession(storage)).toBeNull()
  })

  it('拒绝缺少口令、版本不符或无法解析的数据', () => {
    const storage = memoryStorage()
    storage.setItem(SESSION_KEY, '{"version":1,"passphrase":"","token":""}')
    expect(loadSession(storage)).toBeNull()

    storage.setItem(SESSION_KEY, '{"version":2,"passphrase":"ok","token":""}')
    expect(loadSession(storage)).toBeNull()

    storage.setItem(SESSION_KEY, 'not-json')
    expect(loadSession(storage)).toBeNull()
  })

  it('存储不可用时静默降级', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {
        throw new Error('blocked')
      },
      clear: () => undefined,
      key: () => null,
      length: 0,
    } as Storage
    expect(() => saveSession({ passphrase: 'x', token: 'y' }, broken)).not.toThrow()
    expect(() => clearSession(broken)).not.toThrow()
    expect(loadSession(broken)).toBeNull()
  })
})
