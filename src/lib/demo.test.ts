import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseDemoData } from './schema'

describe('parseDemoData', () => {
  it('模拟数据可解析且不含真实房源', () => {
    const raw = JSON.parse(readFileSync(resolve(__dirname, '../../data/demo.json'), 'utf8'))
    const data = parseDemoData(raw)
    expect(data.listings.length).toBeGreaterThanOrEqual(6)
    expect(data.listings.every((item) => !item.source.url.includes('fang.com'))).toBe(true)
  })
})
