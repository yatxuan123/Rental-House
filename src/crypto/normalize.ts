export const MIN_PASSPHRASE_UNITS = 32

const ZERO_WIDTH = /[​-‏‪-‮⁠-⁤⁦-⁩﻿]/g
// \s 不覆盖 U+0085 等 Unicode 空白，用 White_Space 属性保证“所有空白”与描述一致
const WHITESPACE = /[\p{White_Space}]+/gu

// 不用正则 lookbehind：Safari 16.4 之前会在解析期抛错，整个模块都无法加载
function hasLoneSurrogate(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        index += 1
        continue
      }
      return true
    }
    if (code >= 0xdc00 && code <= 0xdfff) return true
  }
  return false
}

export function passphraseUnits(raw: string): number {
  if (hasLoneSurrogate(raw)) throw new Error('口令包含无效字符')
  return Array.from(raw.replace(WHITESPACE, '').replace(ZERO_WIDTH, '')).length
}

export function normalizePassphrase(raw: string): string {
  if (hasLoneSurrogate(raw)) throw new Error('口令包含无效字符')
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
