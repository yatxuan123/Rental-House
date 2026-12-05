import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { RentalData } from '../types'
import {
  RemoteAuthError,
  RemoteConflictError,
  RemoteUnavailableError,
  loadRemote,
  saveRemote,
} from './sync'

const remoteUrl = 'https://raw.githubusercontent.com/owner/repo/main/data/rental.json'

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

function encodeBase64(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function contentsResponse(sha: string, body: unknown) {
  return new Response(JSON.stringify({ sha, content: encodeBase64(JSON.stringify(body)) }), {
    status: 200,
  })
}

function rawResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200 })
}

// 与 GitHub Contents API 返回的 sha 一样，都是 Git blob sha
function gitBlobSha(text: string): string {
  const bytes = Buffer.from(text, 'utf8')
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
}

describe('loadRemote', () => {
  it('未配置 Token 时读取 raw CDN，并在本地计算 blob sha', async () => {
    const body = JSON.stringify(data())
    const urls: string[] = []
    const fetchImpl = (async (input: RequestInfo | URL) => {
      urls.push(String(input))
      return rawResponse(data())
    }) as unknown as typeof fetch

    const result = await loadRemote({ remoteUrl, fetchImpl })
    expect(result.sha).toBe(gitBlobSha(body))
    expect(result.data.listings[0].title).toBe('示例花园')
    expect(urls).toHaveLength(1)
    expect(urls[0].startsWith(remoteUrl)).toBe(true)
    expect(urls[0]).not.toContain('api.github.com')
  })

  it('配置 Token 时优先走带鉴权的 Contents API', async () => {
    const urls: string[] = []
    const headers: Record<string, string>[] = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      urls.push(String(input))
      headers.push((init?.headers ?? {}) as Record<string, string>)
      return contentsResponse('sha-1', data())
    }) as unknown as typeof fetch

    const result = await loadRemote({ remoteUrl, fetchImpl, token: 'ghp_x' })
    expect(result.sha).toBe('sha-1')
    expect(result.data.listings[0].title).toBe('示例花园')
    expect(urls).toHaveLength(1)
    expect(urls[0]).toContain('api.github.com')
    expect(headers[0].Authorization).toBe('Bearer ghp_x')
  })

  it('Token 被限流或无权限时回退到 raw CDN', async () => {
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
        return rawResponse(data())
      }) as unknown as typeof fetch

      const result = await loadRemote({ remoteUrl, fetchImpl, token: 'ghp_x' })
      expect(result.data.listings[0].title).toBe('示例花园')
      expect(urls).toHaveLength(2)
    }
  })

  it('网络失败、5xx、404 归为 RemoteUnavailableError', async () => {
    const network = (async () => {
      throw new TypeError('Failed to fetch')
    }) as unknown as typeof fetch
    await expect(loadRemote({ remoteUrl, fetchImpl: network })).rejects.toBeInstanceOf(
      RemoteUnavailableError,
    )

    const serverError = (async () => new Response('', { status: 500 })) as unknown as typeof fetch
    await expect(loadRemote({ remoteUrl, fetchImpl: serverError })).rejects.toBeInstanceOf(
      RemoteUnavailableError,
    )

    const missing = (async () => new Response('', { status: 404 })) as unknown as typeof fetch
    await expect(loadRemote({ remoteUrl, fetchImpl: missing })).rejects.toBeInstanceOf(
      RemoteUnavailableError,
    )
  })

  it('格式错误直接报错，不归为网络不可用', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ foo: 1 }), { status: 200 })) as unknown as typeof fetch
    await expect(loadRemote({ remoteUrl, fetchImpl })).rejects.toThrow('远程格式无效')
    await expect(loadRemote({ remoteUrl, fetchImpl })).rejects.not.toBeInstanceOf(
      RemoteUnavailableError,
    )
  })
})

describe('saveRemote', () => {
  it('没有 Token 时抛出 RemoteAuthError', async () => {
    await expect(saveRemote(data(), '  ', { remoteUrl, expectedSha: 'sha-1' })).rejects.toBeInstanceOf(
      RemoteAuthError,
    )
  })

  it('sha 不一致抛 RemoteConflictError 且不发 PUT', async () => {
    let putCount = 0
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') putCount += 1
      return contentsResponse('sha-remote', data())
    }) as unknown as typeof fetch
    await expect(
      saveRemote(data(6), 'token', { remoteUrl, fetchImpl, expectedSha: 'sha-local' }),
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
      saveRemote(data(6), 'token', { remoteUrl, fetchImpl, expectedSha: '' }),
    ).rejects.toBeInstanceOf(RemoteConflictError)
    expect(putCount).toBe(0)
  })

  it('保存时递增版本，提交体是明文 JSON', async () => {
    const today = new Date().toISOString().slice(0, 10)
    let sent: string | null = null
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      if (!init || init.method !== 'PUT') return contentsResponse('sha-1', data())
      sent = String(init.body)
      return new Response(JSON.stringify({ content: { sha: 'sha-2' } }), { status: 200 })
    }) as unknown as typeof fetch

    const result = await saveRemote(data(6), 'token', {
      remoteUrl,
      fetchImpl,
      expectedSha: 'sha-1',
    })
    expect(result).toEqual({ sha: 'sha-2', version: 7 })

    const body = JSON.parse(sent ?? '{}')
    expect(body.sha).toBe('sha-1')
    expect(body.branch).toBe('main')
    const decoded = new TextDecoder().decode(
      Uint8Array.from(atob(body.content), (c) => c.charCodeAt(0)),
    )
    expect(decoded).toContain('示例花园')
    const plain = JSON.parse(decoded) as RentalData
    expect(plain.version).toBe(7)
    expect(plain.updatedAt).toBe(today)
  })

  it('PUT 返回 409 时抛 RemoteConflictError', async () => {
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return new Response(JSON.stringify({ message: 'conflict' }), { status: 409 })
      }
      return contentsResponse('sha-1', data())
    }) as unknown as typeof fetch
    await expect(
      saveRemote(data(6), 'token', { remoteUrl, fetchImpl, expectedSha: 'sha-1' }),
    ).rejects.toBeInstanceOf(RemoteConflictError)
  })

  it('Token 无效抛 RemoteAuthError', async () => {
    const fetchImpl = (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch
    await expect(
      saveRemote(data(6), 'token', { remoteUrl, fetchImpl, expectedSha: 'sha-1' }),
    ).rejects.toBeInstanceOf(RemoteAuthError)
  })
})
