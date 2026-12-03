export const MIN_PASSPHRASE_UNITS = 32

const ZERO_WIDTH = /[​-‍⁠﻿]/g
// \s 不覆盖 U+0085 等 Unicode 空白，用 White_Space 属性保证“所有空白”与描述一致
const WHITESPACE = /[\p{White_Space}]+/gu
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/

export function normalizePassphrase(raw: string): string {
  if (LONE_SURROGATE.test(raw)) throw new Error('口令包含无效字符')
  const stripped = raw.replace(WHITESPACE, '').replace(ZERO_WIDTH, '')
  if (stripped.length === 0) throw new Error('口令不能为空')
  const units = Array.from(stripped)
  if (units.length >= MIN_PASSPHRASE_UNITS) return stripped
  return units.join('') + '0'.repeat(MIN_PASSPHRASE_UNITS - units.length)
}

export function generatePassphrase(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
