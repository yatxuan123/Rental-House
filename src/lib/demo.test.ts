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

  it('模拟数据不含真实地区、站点与偏好值', () => {
    const text = readFileSync(resolve(__dirname, '../../data/demo.json'), 'utf8')
    for (const token of ['福保', '龙岗', '布吉', '横岗', '房天下', 'fang.com', '3000']) {
      expect(text).not.toContain(token)
    }
  })
})
