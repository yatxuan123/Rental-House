import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseRentalData } from './schema'

const raw = JSON.parse(readFileSync(resolve(__dirname, '../../data/rental.json'), 'utf8'))

describe('parseRentalData', () => {
  it('解析仓库里的真实数据', () => {
    const data = parseRentalData(raw, '测试')
    expect(data.version).toBe(1)
    expect(data.listings).toHaveLength(8)
    expect(data.requirements.length).toBeGreaterThan(15)
    expect(data.meta.budgetMax).toBe(3000)
  })

  it('所有 check 都指向存在的条件', () => {
    const data = parseRentalData(raw, '测试')
    const ids = new Set(data.requirements.map((req) => req.id))
    for (const listing of data.listings) {
      for (const check of listing.checks) {
        expect(ids.has(check.requirementId)).toBe(true)
      }
    }
  })

  it('丢弃悬空的 check 引用', () => {
    const data = parseRentalData(
      {
        version: 2,
        requirements: [{ id: 'a', priority: 'P0', name: 'A', standard: '', verify: '', note: '' }],
        listings: [
          {
            id: 'l1',
            title: '测试房源',
            checks: [
              { requirementId: 'a', status: 'match' },
              { requirementId: 'missing', status: 'mismatch' },
            ],
          },
        ],
      },
      '测试',
    )
    expect(data.listings[0].checks).toHaveLength(1)
  })

  it('拒绝非法结构', () => {
    expect(() => parseRentalData({ listings: [] }, '测试')).toThrow(/requirements/)
    expect(() => parseRentalData({ version: 0, requirements: [], listings: [] }, '测试')).toThrow(
      /version/,
    )
  })
})
