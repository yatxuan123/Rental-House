import { describe, expect, it } from 'vitest'
import { TOKEN_KEY, clearToken, loadToken, saveToken } from './session'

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

describe('本机 Token 存储', () => {
  it('保存后可原样读回 Token', () => {
    const storage = memoryStorage()
    saveToken('github_pat_x', storage)
    expect(loadToken(storage)).toBe('github_pat_x')
  })

  it('保存空 Token 会清除已有值', () => {
    const storage = memoryStorage()
    saveToken('github_pat_x', storage)
    saveToken('  ', storage)
    expect(loadToken(storage)).toBe('')
  })

  it('清除后不再返回 Token', () => {
    const storage = memoryStorage()
    saveToken('github_pat_x', storage)
    clearToken(storage)
    expect(loadToken(storage)).toBe('')
  })

  it('从旧口令会话迁移 Token，并删除口令与加密草稿', () => {
    const storage = memoryStorage()
    storage.setItem(
      'rental-session-v1',
      JSON.stringify({ version: 1, passphrase: 'old-pass', token: 'github_pat_old' }),
    )
    storage.setItem('rental-draft-v2', 'encrypted-draft')

    expect(loadToken(storage)).toBe('github_pat_old')
    expect(storage.getItem(TOKEN_KEY)).toBe('github_pat_old')
    expect(storage.getItem('rental-session-v1')).toBeNull()
    expect(storage.getItem('rental-draft-v2')).toBeNull()
  })

  it('旧会话没有 Token 时返回空字符串', () => {
    const storage = memoryStorage()
    storage.setItem(
      'rental-session-v1',
      JSON.stringify({ version: 1, passphrase: 'old-pass', token: '' }),
    )
    expect(loadToken(storage)).toBe('')
    expect(storage.getItem(TOKEN_KEY)).toBeNull()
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
    expect(() => saveToken('x', broken)).not.toThrow()
    expect(() => clearToken(broken)).not.toThrow()
    expect(loadToken(broken)).toBe('')
  })
})
