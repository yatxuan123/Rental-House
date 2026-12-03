import { describe, expect, it } from 'vitest'
import type { RentalData } from '../types'
import { loadDemoSnapshot } from '../lib/demo'
import { buildSavePayload, shouldUseDraft } from '../lib/drafts'

function data(version: number): RentalData {
  return {
    version,
    updatedAt: '',
    meta: { target: '', budgetMax: 3000, occupants: '', commuteLimitMinutes: 55, commuteNote: '' },
    requirements: [],
    listings: [],
  }
}

describe('loadDemoSnapshot', () => {
  it('HTTP 500 时抛出可展示错误', async () => {
    const fetchImpl = (async () => new Response('', { status: 500 })) as unknown as typeof fetch
    await expect(loadDemoSnapshot(fetchImpl, '/data/demo.json')).rejects.toThrow(
      '模拟数据读取失败（HTTP 500）',
    )
  })

  it('正常返回时解析为 RentalData', async () => {
    const body = JSON.stringify({ version: 1, requirements: [], listings: [] })
    const fetchImpl = (async () => new Response(body, { status: 200 })) as unknown as typeof fetch
    const result = await loadDemoSnapshot(fetchImpl, '/data/demo.json')
    expect(result.version).toBe(1)
  })
})

describe('buildSavePayload', () => {
  it('草稿带上远端 sha 与版本', () => {
    const payload = buildSavePayload(data(7), 'sha-9')
    expect(payload.sourceSha).toBe('sha-9')
    expect(payload.sourceVersion).toBe(7)
    expect(payload.data.version).toBe(7)
  })
})

describe('shouldUseDraft', () => {
  it('草稿版本不早于远端时采用', () => {
    expect(shouldUseDraft({ sourceVersion: 5 } as never, 5)).toBe(true)
    expect(shouldUseDraft({ sourceVersion: 6 } as never, 5)).toBe(true)
  })

  it('远端更新时弃用草稿', () => {
    expect(shouldUseDraft({ sourceVersion: 4 } as never, 5)).toBe(false)
  })
})
