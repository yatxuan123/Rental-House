import type { RentalData } from '../types'
import { normalizePassphrase } from '../crypto/normalize'
import { parseRentalData } from './schema'

export function parseBootstrapFile(text: string): RentalData {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('文件不是合法 JSON')
  }
  try {
    return parseRentalData(raw, '本地数据')
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : '本地数据格式无效')
  }
}

// 两遍都按同一规则归一后比较，返回归一后的口令供加密与后续会话使用
export function confirmPassphrase(first: string, second: string): string {
  const a = normalizePassphrase(first)
  const b = normalizePassphrase(second)
  if (a !== b) throw new Error('两次输入的口令不一致')
  return a
}
