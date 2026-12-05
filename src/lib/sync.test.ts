import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { RentalData } from '../types'
import { open, seal, AAD_DATA } from '../crypto/envelope'
import {
  RemoteAuthError,
  RemoteConflictError,
  RemoteUnavailableError,
  createEncryptedRemote,
  loadEncryptedRemote,
  saveEncryptedRemote,
} from './sync'

const remoteUrl = 'https://raw.githubusercontent.com/owner/repo/main/data/rental.enc.json'
const fastIterations = 100000

function data(version = 5): RentalData {
  return {
    version,
    updatedAt: '2026-12-03',
    meta: {
      target: '示例站',
      budgetMax: 3000,
      occupants: '2 人',
      commuteLimitMinutes: 55,
      commuteNote: '',
    },
    requirements: [],
    listings: [
      {
        id: 'l1',
        title: '示例花园',
        community: '示例花园',
        district: '',
        area: '',
        rent: 2000,
        layout: '2室1厅',
        sizeSqm: 60,
        floor: '',
        totalFloors: null,
        hasElevator: true,
        facing: '',
        gas: 'undetermined',
        toilet: 'undetermined',
        balcony: 'undetermined',
        location: {
          address: '',
          nearestStation: '',
          metroLines: [],
          walkToStationMeters: null,
          transfer: '',
          stationsToFubao: null,
          commuteEstimateMinutes: null,
          commuteVerified: false,
        },
        source: { platform: '', url: '' },
        checks: [],
        contactStatus: 'uncontacted',
        note: '',
        createdAt: '',
        updatedAt: '',
      },
    ],
  }
}

function contentsResponse(sha: string, plain: RentalData, envelope: unknown) {
  const encoded = (() => {
    const bytes = new TextEncoder().encode(JSON.stringify(envelope))
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    return btoa(binary)
  })()
  return new Response(JSON.stringify({ sha, content: encoded }), { status: 200 })
}

function rawResponse(envelope: unknown) {
  return new Response(JSON.stringify(envelope), { status: 200 })
}

// 与 GitHub Contents API 返回的 sha 一样，都是 Git blob sha
function gitBlobSha(text: string): string {
  const bytes = Buffer.from(text, 'utf8')
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
}

describe('loadEncryptedRemote', () => {
  it('未配置 Token 时读取 raw CDN，并在本地计算 blob sha', async () => {
    const plain = data()
    const envelope = await seal('abc', plain, AAD_DATA, fastIterations)
    const body = JSON.stringify(envelope)
    const urls: string[] = []
    const fetchImpl = (async (input: RequestInfo | URL) => {
      urls.push(String(input))
      return rawResponse(envelope)
    }) as unknown as typeof fetch

    const result = await loadEncryptedRemote('abc', { remoteUrl, fetchImpl })
    expect(result.sha).toBe(gitBlobSha(body))
    expect(result.data.listings[0].title).toBe('示例花园')
    expect(urls).toHaveLength(1)
    expect(urls[0].startsWith(remoteUrl)).toBe(true)
    expect(urls[0]).not.toContain('api.github.com')
  })

  it('配置 Token 时优先走带鉴权的 Contents API', async () => {
    const plain = data()
    const envelope = await seal('abc', plain, AAD_DATA, fastIterations)
    const urls: string[] = []
    const headers: Record<string, string>[] = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      urls.push(String(input))
      headers.push((init?.headers ?? {}) as Record<string, string>)
      return contentsResponse('sha-1', plain, envelope)
    }) as unknown as typeof fetch

    const result = await loadEncryptedRemote('abc', { remoteUrl, fetchImpl, token: 'ghp_x' })
    expect(result.sha).toBe('sha-1')
    expect(result.data.listings[0].title).toBe('示例花园')
    expect(urls).toHaveLength(1)
    expect(urls[0]).toContain('api.github.com')
    expect(headers[0].Authorization).toBe('Bearer ghp_x')
  })

  it('Token 被限流或无权限时回退到 raw CDN，仍能解锁', async () => {
    const envelope = await seal('abc', data(), AAD_DATA, fastIterations)
    const cases: Array<() => Promise<Response>> = [
      async () => new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }),
      async () => new Response('', { status: 429 }),
      async () => new Response('{}', { status: 401 }),
    ]
    for (const apiResponse of cases) {
      const urls: string[] = []
      const fetchImpl = (async (input: RequestInfo | URL) => {
        urls.push(String(input))
        if (String(input).includes('api.github.com')) return apiResponse()
        return rawResponse(envelope)
      }) as unknown as typeof fetch

      const result = await loadEncryptedRemote('abc', { remoteUrl, fetchImpl, token: 'ghp_x' })
      expect(result.data.listings[0].title).toBe('示例花园')
      expect(urls).toHaveLength(2)
    }
  })

  it('口令错误时抛出可识别错误', async () => {
    const envelope = await seal('abc', data(), AAD_DATA, fastIterations)
    const fetchImpl = (async () => rawResponse(envelope)) as unknown as typeof fetch
    await expect(loadEncryptedRemote('wrong', { remoteUrl, fetchImpl })).rejects.toThrow(
      '口令错误或数据已损坏',
    )
  })

  it('网络失败、5xx、404 归为 RemoteUnavailableError', async () => {
    const network = (async () => {
      throw new TypeError('Failed to fetch')
    }) as unknown as typeof fetch
    await expect(loadEncryptedRemote('abc', { remoteUrl, fetchImpl: network })).rejects.toBeInstanceOf(
      RemoteUnavailableError,
    )

    const serverError = (async () => new Response('', { status: 500 })) as unknown as typeof fetch
    await expect(
      loadEncryptedRemote('abc', { remoteUrl, fetchImpl: serverError }),
    ).rejects.toBeInstanceOf(RemoteUnavailableError)

    const missing = (async () => new Response('', { status: 404 })) as unknown as typeof fetch
    await expect(
      loadEncryptedRemote('abc', { remoteUrl, fetchImpl: missing }),
    ).rejects.toBeInstanceOf(RemoteUnavailableError)
  })

  it('口令错误不属于 RemoteUnavailableError', async () => {
    const envelope = await seal('abc', data(), AAD_DATA, fastIterations)
    const fetchImpl = (async () => rawResponse(envelope)) as unknown as typeof fetch
    await expect(loadEncryptedRemote('wrong', { remoteUrl, fetchImpl })).rejects.not.toBeInstanceOf(
      RemoteUnavailableError,
    )
  })

  it('两条通道都被限流时归为 RemoteUnavailableError', async () => {
    const rateLimited = (async () =>
      new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0' } })) as unknown as typeof fetch
    await expect(
      loadEncryptedRemote('abc', { remoteUrl, fetchImpl: rateLimited }),
    ).rejects.toBeInstanceOf(RemoteUnavailableError)

    const tooMany = (async () => new Response('', { status: 429 })) as unknown as typeof fetch
    await expect(
      loadEncryptedRemote('abc', { remoteUrl, fetchImpl: tooMany }),
    ).rejects.toBeInstanceOf(RemoteUnavailableError)
  })
})

describe('saveEncryptedRemote', () => {
  it('没有 Token 时抛出 RemoteAuthError', async () => {
    await expect(
      saveEncryptedRemote('abc', data(), '  ', { remoteUrl, expectedSha: 'sha-1' }),
    ).rejects.toBeInstanceOf(RemoteAuthError)
  })

  it('sha 不一致抛 RemoteConflictError 且不发 PUT', async () => {
    let putCount = 0
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') putCount += 1
      return contentsResponse('sha-remote', data(), {})
    }) as unknown as typeof fetch
    await expect(
      saveEncryptedRemote('abc', data(6), 'token', {
        remoteUrl,
        fetchImpl,
        expectedSha: 'sha-local',
      }),
    ).rejects.toBeInstanceOf(RemoteConflictError)
    expect(putCount).toBe(0)
  })

  it('远端缺少 sha 时拒绝保存，不发 PUT', async () => {
    let putCount = 0
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') putCount += 1
      return new Response(JSON.stringify({ content: 'e30=' }), { status: 200 })
    }) as unknown as typeof fetch
    await expect(
      saveEncryptedRemote('abc', data(6), 'token', { remoteUrl, fetchImpl, expectedSha: '' }),
    ).rejects.toBeInstanceOf(RemoteConflictError)
    expect(putCount).toBe(0)
  })

  it('保存时递增业务版本，提交体解码后是信封且不含明文', async () => {
    const today = new Date().toISOString().slice(0, 10)
    let sent: string | null = null
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      if (!init || init.method !== 'PUT') {
        const envelope = await seal('abc', data(), AAD_DATA, fastIterations)
        return contentsResponse('sha-1', data(), envelope)
      }
      sent = String(init.body)
      return new Response(JSON.stringify({ content: { sha: 'sha-2' } }), { status: 200 })
    }) as unknown as typeof fetch

    const result = await saveEncryptedRemote('abc', data(6), 'token', {
      remoteUrl,
      fetchImpl,
      expectedSha: 'sha-1',
    })
    expect(result).toEqual({ sha: 'sha-2', version: 7 })
    const body = JSON.parse(sent ?? '{}')
    const decoded = new TextDecoder().decode(
      Uint8Array.from(atob(body.content), (c) => c.charCodeAt(0)),
    )
    expect(decoded).toContain('ciphertext')
    expect(decoded).not.toContain('示例花园')

    const plain = await open('abc', JSON.parse(decoded), AAD_DATA)
    expect(plain.version).toBe(7)
    expect(plain.updatedAt).toBe(today)
    expect(plain.listings[0].title).toBe('示例花园')
  })

  it('PUT 返回 409 时抛 RemoteConflictError', async () => {
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return new Response(JSON.stringify({ message: 'conflict' }), { status: 409 })
      }
      const envelope = await seal('abc', data(), AAD_DATA, fastIterations)
      return contentsResponse('sha-1', data(), envelope)
    }) as unknown as typeof fetch
    await expect(
      saveEncryptedRemote('abc', data(6), 'token', { remoteUrl, fetchImpl, expectedSha: 'sha-1' }),
    ).rejects.toBeInstanceOf(RemoteConflictError)
  })

  it('Token 无效抛 RemoteAuthError', async () => {
    const fetchImpl = (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch
    await expect(
      saveEncryptedRemote('abc', data(6), 'token', { remoteUrl, fetchImpl, expectedSha: 'sha-1' }),
    ).rejects.toBeInstanceOf(RemoteAuthError)
  })
})

describe('createEncryptedRemote', () => {
  const today = new Date().toISOString().slice(0, 10)

  it('没有 Token 时不发任何请求', async () => {
    let calls = 0
    const fetchImpl = (async () => {
      calls += 1
      return new Response('', { status: 404 })
    }) as unknown as typeof fetch
    await expect(
      createEncryptedRemote('abc', data(), '  ', { remoteUrl, fetchImpl }),
    ).rejects.toBeInstanceOf(RemoteAuthError)
    expect(calls).toBe(0)
  })

  it('远端不存在时创建：GET 后不带 sha 的 PUT，提交体为信封', async () => {
    let sent: string | null = null
    const headers: Record<string, string>[] = []
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      headers.push((init?.headers ?? {}) as Record<string, string>)
      if (!init || init.method !== 'PUT') return new Response('', { status: 404 })
      sent = String(init.body)
      return new Response(JSON.stringify({ content: { sha: 'sha-new' } }), { status: 201 })
    }) as unknown as typeof fetch

    const result = await createEncryptedRemote('abc', data(5), 'token', { remoteUrl, fetchImpl })
    expect(result).toMatchObject({ sha: 'sha-new', version: 5 })
    expect(result.data.updatedAt).toBe(today)
    expect(result.data.listings[0].title).toBe('示例花园')

    const body = JSON.parse(sent ?? '{}')
    expect(body).not.toHaveProperty('sha')
    expect(body.branch).toBe('main')
    const decoded = new TextDecoder().decode(
      Uint8Array.from(atob(body.content), (c) => c.charCodeAt(0)),
    )
    expect(decoded).not.toContain('示例花园')
    const plain = await open('abc', JSON.parse(decoded), AAD_DATA)
    expect(plain.version).toBe(5)
    expect(plain.updatedAt).toBe(today)
    expect(plain.listings[0].title).toBe('示例花园')
    expect(headers.every((header) => header.Authorization === 'Bearer token')).toBe(true)
  })

  it('远端已有文件时拒绝创建且不发 PUT', async () => {
    let putCount = 0
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') putCount += 1
      return new Response(JSON.stringify({ sha: 'sha-exists', content: 'e30=' }), { status: 200 })
    }) as unknown as typeof fetch
    await expect(
      createEncryptedRemote('abc', data(), 'token', { remoteUrl, fetchImpl }),
    ).rejects.toBeInstanceOf(RemoteConflictError)
    expect(putCount).toBe(0)
  })

  it('网络失败、5xx、429、限流 403 时拒绝创建，且从不发 PUT', async () => {
    const cases: Array<() => Promise<Response>> = [
      async () => {
        throw new TypeError('Failed to fetch')
      },
      async () => new Response('', { status: 503 }),
      async () => new Response('', { status: 429 }),
      async () =>
        new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }),
    ]
    for (const respond of cases) {
      const methods: string[] = []
      const fetchImpl = (async (_url: string, init?: RequestInit) => {
        methods.push(init?.method ?? 'GET')
        return respond()
      }) as unknown as typeof fetch
      await expect(
        createEncryptedRemote('abc', data(), 'token', { remoteUrl, fetchImpl }),
      ).rejects.toBeInstanceOf(RemoteUnavailableError)
      expect(methods).toEqual(['GET'])
    }
  })

  it('创建请求禁止跟随重定向', async () => {
    const redirects: Array<RequestRedirect | undefined> = []
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      redirects.push(init?.redirect)
      if (init?.method === 'PUT') {
        return new Response(JSON.stringify({ content: { sha: 'sha-new' } }), { status: 201 })
      }
      return new Response('', { status: 404 })
    }) as unknown as typeof fetch
    await createEncryptedRemote('abc', data(), 'token', { remoteUrl, fetchImpl })
    expect(redirects).toEqual(['error', 'error'])
  })

  it('GET 401 时拒绝且不发 PUT', async () => {
    let putCount = 0
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') putCount += 1
      return new Response('{}', { status: 401 })
    }) as unknown as typeof fetch
    await expect(
      createEncryptedRemote('abc', data(), 'token', { remoteUrl, fetchImpl }),
    ).rejects.toBeInstanceOf(RemoteAuthError)
    expect(putCount).toBe(0)
  })

  it('并发创建：PUT 422 或 409 按冲突处理', async () => {
    for (const status of [422, 409]) {
      const fetchImpl = (async (_url: string, init?: RequestInit) => {
        if (init?.method === 'PUT') return new Response('{}', { status })
        return new Response('', { status: 404 })
      }) as unknown as typeof fetch
      await expect(
        createEncryptedRemote('abc', data(), 'token', { remoteUrl, fetchImpl }),
      ).rejects.toBeInstanceOf(RemoteConflictError)
    }
  })

  it('PUT 401 时抛 RemoteAuthError', async () => {
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return new Response('{}', { status: 401 })
      return new Response('', { status: 404 })
    }) as unknown as typeof fetch
    await expect(
      createEncryptedRemote('abc', data(), 'token', { remoteUrl, fetchImpl }),
    ).rejects.toBeInstanceOf(RemoteAuthError)
  })
})
