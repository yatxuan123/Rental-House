import { parseDemoData } from './schema'
import type { RentalData } from '../types'

export const DEFAULT_DEMO_URL = `${import.meta.env.BASE_URL}data/demo.json`

export async function loadDemoSnapshot(
  fetchImpl: typeof fetch = fetch,
  demoUrl: string = DEFAULT_DEMO_URL,
): Promise<RentalData> {
  const response = await fetchImpl(demoUrl, { cache: 'no-store' })
  if (!response.ok) throw new Error(`模拟数据读取失败（HTTP ${response.status}）`)
  const raw: unknown = await response.json()
  return parseDemoData(raw)
}
