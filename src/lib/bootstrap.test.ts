import { describe, expect, it } from 'vitest'
import { confirmPassphrase, parseBootstrapFile } from './bootstrap'

const valid = JSON.stringify({
  version: 3,
  meta: { target: '示例', budgetMax: 3000, occupants: '2 人', commuteLimitMinutes: 55, commuteNote: '' },
  requirements: [{ id: 'r1', priority: 'P0', name: '示例条件' }],
  listings: [{ id: 'l1', title: '示例房源' }],
})

describe('parseBootstrapFile', () => {
  it('解析合法 JSON 并返回 RentalData', () => {
    const data = parseBootstrapFile(valid)
    expect(data.version).toBe(3)
    expect(data.listings[0].title).toBe('示例房源')
  })

  it('非 JSON 时报可读错误', () => {
    expect(() => parseBootstrapFile('not json')).toThrow('不是合法 JSON')
  })

  it('结构非法时拒绝', () => {
    expect(() => parseBootstrapFile('{"listings":[]}')).toThrow('requirements')
  })

  it('房源缺少必需字段时整体拒绝，不静默丢条目', () => {
    const raw = JSON.stringify({
      version: 1,
      requirements: [],
      listings: [{ id: 'ok', title: '完整房源' }, { id: 'broken' }],
    })
    expect(() => parseBootstrapFile(raw)).toThrow('无法识别的条目')
  })

  it('核对记录指向不存在的条件时拒绝', () => {
    const raw = JSON.stringify({
      version: 1,
      requirements: [],
      listings: [
        {
          id: 'l1',
          title: '房源',
          checks: [{ requirementId: 'missing', status: 'match' }],
        },
      ],
    })
    expect(() => parseBootstrapFile(raw)).toThrow('无法识别的条目')
  })
})

describe('confirmPassphrase', () => {
  it('两次一致时返回归一后的口令', () => {
    expect(confirmPassphrase('abc', 'abc')).toBe('abc' + '0'.repeat(29))
  })

  it('空或全空白拒绝', () => {
    expect(() => confirmPassphrase('', '')).toThrow('口令不能为空')
    expect(() => confirmPassphrase(' \t　', ' \t　')).toThrow('口令不能为空')
  })

  it('两次不一致拒绝', () => {
    expect(() => confirmPassphrase('abc', 'abd')).toThrow('两次输入的口令不一致')
  })

  it('按归一规则比较，a b 与 ab 视为相同', () => {
    expect(confirmPassphrase('a b', 'ab')).toBe('ab' + '0'.repeat(30))
  })
})
