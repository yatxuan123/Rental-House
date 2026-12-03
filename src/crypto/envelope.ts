import { normalizePassphrase } from './normalize.ts'

export const DEFAULT_ITERATIONS = 600000
export const MIN_ITERATIONS = 100000
export const MAX_ITERATIONS = 2000000
// AAD 绑定具体数据集，避免同一口令下把别的项目的信封换进来
const DATASET_ID = 'Rental-House/data/rental.enc.json'
export const AAD_DATA = `rental-data-v1:${DATASET_ID}`
export const AAD_DRAFT = 'rental-draft-v1'
const SALT_BYTES = 16
const NONCE_BYTES = 12
const TAG_BITS = 128
// GitHub Contents API 对超过 1 MB 的文件返回空 content，因此上限压在 1,000,000 个字符以内
const MAX_CIPHERTEXT_CHARS = 1_000_000

export interface Envelope {
  formatVersion: 1
  kdf: { name: 'PBKDF2-SHA-256'; iterations: number; salt: string }
  nonce: string
  ciphertext: string
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseEnvelope(raw: unknown): Envelope {
  if (!isRecord(raw)) throw new Error('格式无效：不是对象')
  if (raw.formatVersion !== 1) throw new Error('不支持的数据格式')
  const kdf = raw.kdf
  if (!isRecord(kdf) || kdf.name !== 'PBKDF2-SHA-256') throw new Error('格式无效：KDF 不支持')
  const iterations = kdf.iterations
  if (typeof iterations !== 'number' || !Number.isInteger(iterations)) {
    throw new Error('格式无效：迭代次数')
  }
  if (iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    throw new Error('迭代次数超出允许范围')
  }
  if (typeof kdf.salt !== 'string' || kdf.salt.length === 0) throw new Error('格式无效：缺少盐')
  if (typeof raw.nonce !== 'string' || raw.nonce.length === 0) throw new Error('格式无效：缺少 nonce')
  if (typeof raw.ciphertext !== 'string' || raw.ciphertext.length === 0) {
    throw new Error('格式无效：缺少密文')
  }

  if (raw.ciphertext.length > MAX_CIPHERTEXT_CHARS) throw new Error('格式无效：密文过长')
  if (kdf.salt.length !== 22) throw new Error('格式无效：长度不符')
  if (raw.nonce.length !== 16) throw new Error('格式无效：长度不符')
  if (raw.ciphertext.length <= 22) throw new Error('格式无效：密文过短')
  // 约定为无填充 Base64URL；atob 还接受 = + /，不先拦住就会解码出不同字节
  const BASE64URL = /^[A-Za-z0-9_-]+$/
  if (!BASE64URL.test(kdf.salt) || !BASE64URL.test(raw.nonce) || !BASE64URL.test(raw.ciphertext)) {
    throw new Error('格式无效：Base64URL 编码错误')
  }

  let salt: Uint8Array
  let nonce: Uint8Array
  let ciphertext: Uint8Array
  try {
    salt = fromBase64Url(kdf.salt)
    nonce = fromBase64Url(raw.nonce)
    ciphertext = fromBase64Url(raw.ciphertext)
  } catch {
    throw new Error('格式无效：Base64URL 编码错误')
  }
  if (salt.length !== SALT_BYTES || nonce.length !== NONCE_BYTES) throw new Error('格式无效：长度不符')
  if (ciphertext.length <= TAG_BITS / 8) throw new Error('格式无效：密文过短')

  return {
    formatVersion: 1,
    kdf: { name: 'PBKDF2-SHA-256', iterations, salt: kdf.salt },
    nonce: raw.nonce,
    ciphertext: raw.ciphertext,
  }
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(normalizePassphrase(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function seal(
  passphrase: string,
  payload: unknown,
  aad: string,
  iterations: number = DEFAULT_ITERATIONS,
): Promise<Envelope> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES))
  const key = await deriveKey(passphrase, salt, iterations)
  const plaintext = new TextEncoder().encode(JSON.stringify(payload))
  // 与读取侧共用同一个上限，避免写出去却读不回来
  if (Math.ceil((plaintext.length + TAG_BITS / 8) / 3) * 4 > MAX_CIPHERTEXT_CHARS) {
    throw new Error('数据过大，无法加密保存')
  }
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: nonce as BufferSource,
      additionalData: new TextEncoder().encode(aad),
      tagLength: TAG_BITS,
    },
    key,
    plaintext,
  )
  return {
    formatVersion: 1,
    kdf: { name: 'PBKDF2-SHA-256', iterations, salt: toBase64Url(salt) },
    nonce: toBase64Url(nonce),
    ciphertext: toBase64Url(new Uint8Array(ciphertext)),
  }
}

export async function open(passphrase: string, envelope: unknown, aad: string): Promise<unknown> {
  const parsed = parseEnvelope(envelope)
  const key = await deriveKey(passphrase, fromBase64Url(parsed.kdf.salt), parsed.kdf.iterations)
  let plaintext: ArrayBuffer
  try {
    plaintext = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64Url(parsed.nonce) as BufferSource,
        additionalData: new TextEncoder().encode(aad),
        tagLength: TAG_BITS,
      },
      key,
      fromBase64Url(parsed.ciphertext) as BufferSource,
    )
  } catch {
    throw new Error('口令错误或数据已损坏')
  }
  try {
    return JSON.parse(new TextDecoder().decode(plaintext))
  } catch {
    throw new Error('口令错误或数据已损坏')
  }
}
