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
  let data: RentalData
  try {
    data = parseRentalData(raw, '本地数据')
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : '本地数据格式无效')
  }
  // parseRentalData 会丢弃无效条目；导入时静默丢数据不可接受
  const source = raw as { requirements: unknown[]; listings: unknown[] }
  const sourceChecks = source.listings.reduce((sum: number, item) => {
    const checks = (item as { checks?: unknown }).checks
    return sum + (Array.isArray(checks) ? checks.length : 0)
  }, 0)
  const parsedChecks = data.listings.reduce((sum, listing) => sum + listing.checks.length, 0)
  if (
    data.requirements.length !== source.requirements.length ||
    data.listings.length !== source.listings.length ||
    parsedChecks !== sourceChecks
  ) {
    throw new Error('本地数据包含无法识别的条目，未创建；请先修复文件')
  }
  return data
}

// 两遍都按同一规则归一后比较，返回归一后的口令供加密与后续会话使用
export function confirmPassphrase(first: string, second: string): string {
  const a = normalizePassphrase(first)
  const b = normalizePassphrase(second)
  if (a !== b) throw new Error('两次输入的口令不一致')
  return a
}
