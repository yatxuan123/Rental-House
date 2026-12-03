import { describe, expect, it } from 'vitest'
import { AAD_DATA, AAD_DRAFT, open, parseEnvelope, seal } from './envelope'

const fast = 100000

describe('envelope', () => {
  it('往返保留中文与 emoji', async () => {
    const payload = { note: '两室一厅 🏠', n: 1 }
    const env = await seal('abc', payload, AAD_DATA, fast)
    expect(await open('abc', env, AAD_DATA)).toEqual(payload)
  })

  it('不同 nonce，同一明文两次密文不同', async () => {
    const a = await seal('abc', { x: 1 }, AAD_DATA, fast)
    const b = await seal('abc', { x: 1 }, AAD_DATA, fast)
    expect(a.nonce).not.toBe(b.nonce)
    expect(a.ciphertext).not.toBe(b.ciphertext)
  })

  it('错误口令返回可识别错误', async () => {
    const env = await seal('abc', { x: 1 }, AAD_DATA, fast)
    await expect(open('abd', env, AAD_DATA)).rejects.toThrow('口令错误或数据已损坏')
  })

  it('AAD 不匹配时拒绝', async () => {
    const env = await seal('abc', { x: 1 }, AAD_DATA, fast)
    await expect(open('abc', env, AAD_DRAFT)).rejects.toThrow('口令错误或数据已损坏')
  })

  it('迭代次数越界拒绝且不执行', () => {
    expect(() =>
      parseEnvelope({
        formatVersion: 1,
        kdf: { name: 'PBKDF2-SHA-256', iterations: 1e9, salt: 'AAAA' },
        nonce: 'AAAA',
        ciphertext: 'AAAA',
      }),
    ).toThrow('迭代次数超出允许范围')
  })

  it('盐或 nonce 长度不对时拒绝', () => {
    expect(() =>
      parseEnvelope({
        formatVersion: 1,
        kdf: { name: 'PBKDF2-SHA-256', iterations: fast, salt: 'AA' },
        nonce: 'AAAA',
        ciphertext: 'AAAA',
      }),
    ).toThrow('格式无效')
  })

  it('formatVersion 不是 1 时拒绝', () => {
    expect(() => parseEnvelope({ formatVersion: 2 })).toThrow('不支持的数据格式')
  })

  it('超长密文在解码前被拒绝', () => {
    expect(() =>
      parseEnvelope({
        formatVersion: 1,
        kdf: { name: 'PBKDF2-SHA-256', iterations: fast, salt: 'A'.repeat(22) },
        nonce: 'A'.repeat(16),
        ciphertext: 'A'.repeat(4_000_001),
      }),
    ).toThrow('密文过长')
  })

  it('AAD 绑定数据集标识，跨数据集信封不可解', async () => {
    const env = await seal('abc', { x: 1 }, AAD_DATA, fast)
    expect(AAD_DATA).toContain('Rental-House')
    await expect(open('abc', env, 'rental-data-v1')).rejects.toThrow('口令错误或数据已损坏')
  })

  it('写入侧拒绝超大数据，避免产出读不回的信封', async () => {
    const huge = { note: 'x'.repeat(900_000) }
    await expect(seal('abc', huge, AAD_DATA, fast)).rejects.toThrow('数据过大')
  })

  it('拒绝带填充或标准 Base64 字符的信封字段', () => {
    const base = {
      formatVersion: 1,
      kdf: { name: 'PBKDF2-SHA-256', iterations: fast, salt: 'A'.repeat(22) },
      nonce: 'A'.repeat(16),
      ciphertext: 'A'.repeat(40),
    }
    expect(() => parseEnvelope({ ...base, kdf: { ...base.kdf, salt: 'A'.repeat(21) + '=' } })).toThrow(
      'Base64URL',
    )
    expect(() => parseEnvelope({ ...base, nonce: 'A'.repeat(15) + '+' })).toThrow('Base64URL')
    expect(() => parseEnvelope({ ...base, ciphertext: 'A'.repeat(39) + '/' })).toThrow('Base64URL')
  })

  it('正常规模的房源数据可以往返', async () => {
    const payload = { listings: Array.from({ length: 200 }, (_, i) => ({ id: `l${i}`, note: '示例' })) }
    const env = await seal('abc', payload, AAD_DATA, fast)
    expect(env.ciphertext.length).toBeLessThan(1_000_000)
    expect(await open('abc', env, AAD_DATA)).toEqual(payload)
  })
})
