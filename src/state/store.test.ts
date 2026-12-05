import { describe, expect, it } from 'vitest'
import { loadDemoSnapshot } from '../lib/demo'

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
