import { describe, expect, it } from 'vitest'
import type { RentalData } from '../types'
import { pickFresher, saveRemoteSnapshot } from './remote'

const remoteUrl = 'https://raw.githubusercontent.com/owner/repo/main/data/rental.json'

function snapshot(version: number): RentalData {
  return {
    version,
    updatedAt: '2026-12-01',
    meta: { target: '福保', budgetMax: 3000, occupants: '', commuteLimitMinutes: 55, commuteNote: '' },
    requirements: [],
    listings: [],
  }
}

function encode(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

describe('pickFresher', () => {
  it('远端版本更大才覆盖', () => {
    const local = snapshot(3)
    const remote = snapshot(4)
    expect(pickFresher(local, remote).version).toBe(4)
    expect(pickFresher(local, snapshot(3)).version).toBe(3)
    expect(pickFresher(local, snapshot(2)).version).toBe(3)
  })
})

describe('saveRemoteSnapshot', () => {
  it('版本一致时提交并递增版本号', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init })
      if (!init || init.method !== 'PUT') {
        return new Response(JSON.stringify({ sha: 'sha-old', content: encode(snapshot(5)) }), {
          status: 200,
        })
      }
      const body = JSON.parse(String(init.body))
      const decoded = JSON.parse(atob(body.content))
      expect(decoded.version).toBe(6)
      expect(body.sha).toBe('sha-old')
      return new Response(JSON.stringify({ content: { sha: 'sha-new' } }), { status: 200 })
    }) as typeof fetch

    const result = await saveRemoteSnapshot(snapshot(5), 'token', {
      remoteUrl,
      fetchImpl,
      expectedVersion: 5,
    })
    expect(result).toEqual({ sha: 'sha-new', version: 6 })
    expect(calls).toHaveLength(2)
  })

  it('版本不一致时中止', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ sha: 'sha-old', content: encode(snapshot(7)) }), {
        status: 200,
      })) as typeof fetch

    await expect(
      saveRemoteSnapshot(snapshot(5), 'token', { remoteUrl, fetchImpl, expectedVersion: 5 }),
    ).rejects.toThrow(/版本冲突/)
  })

  it('缺少 Token 时拒绝保存', async () => {
    await expect(saveRemoteSnapshot(snapshot(1), '  ')).rejects.toThrow(/Token/)
  })
})
