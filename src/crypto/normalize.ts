export const MIN_PASSPHRASE_UNITS = 32

const ZERO_WIDTH = /[​-‍⁠﻿]/g
const WHITESPACE = /[\s　]+/gu

export function normalizePassphrase(raw: string): string {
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
