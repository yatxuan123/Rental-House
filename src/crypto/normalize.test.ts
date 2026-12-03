import { describe, expect, it } from 'vitest'
import { generatePassphrase, normalizePassphrase } from './normalize'

describe('normalizePassphrase', () => {
  it('去掉全部空白（含 U+3000 与换行）', () => {
    expect(normalizePassphrase(' a b　c\n')).toBe('abc' + '0'.repeat(29))
  })

  it('中间空白也去掉，a b 与 ab 归一相同', () => {
    expect(normalizePassphrase('a b')).toBe(normalizePassphrase('ab'))
  })

  it('去空白后为空则拒绝', () => {
    expect(() => normalizePassphrase(' \t\n　 ')).toThrow('口令不能为空')
  })

  it('只有零宽字符视为空', () => {
    expect(() => normalizePassphrase('​‌')).toThrow('口令不能为空')
  })

  it('方向标记等不可见格式字符也视为空', () => {
    expect(() => normalizePassphrase('‎‏')).toThrow('口令不能为空')
    expect(() => normalizePassphrase('‪‮')).toThrow('口令不能为空')
    expect(() => normalizePassphrase('⁦⁩')).toThrow('口令不能为空')
  })

  it('超过 32 个字符不截断', () => {
    expect(normalizePassphrase('x'.repeat(40))).toBe('x'.repeat(40))
  })

  it('按 Unicode 字符计数，emoji 算 1 个', () => {
    expect(Array.from(normalizePassphrase('🙂')).length).toBe(32)
  })

  it('只含 U+0085 等 Unicode 空白也算空', () => {
    expect(() => normalizePassphrase('\u0085')).toThrow('口令不能为空')
    expect(() => normalizePassphrase('   ')).toThrow('口令不能为空')
  })

  it('拒绝孤立代理项，合法代理对仍然可用', () => {
    expect(() => normalizePassphrase('\ud800')).toThrow('口令包含无效字符')
    expect(() => normalizePassphrase('\udc00abc')).toThrow('口令包含无效字符')
    expect(normalizePassphrase('🙂')).toBe('🙂' + '0'.repeat(31))
  })
})

describe('generatePassphrase', () => {
  it('生成 43 个 Base64URL 字符且两次不同', () => {
    const a = generatePassphrase()
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(a).not.toBe(generatePassphrase())
  })
})
