import type { RentalData } from '../types'
import { AAD_DRAFT, open, seal } from '../crypto/envelope'
import { parseRentalData } from './schema'

export const DRAFT_KEY = 'rental-draft-v2'

export interface DraftPayload {
  data: RentalData
  sourceSha: string
  sourceVersion: number
}

export async function saveDraft(
  passphrase: string,
  payload: DraftPayload,
  storage: Storage = window.localStorage,
  iterations?: number,
): Promise<void> {
  const envelope = await seal(passphrase, payload, AAD_DRAFT, iterations)
  try {
    storage.setItem(DRAFT_KEY, JSON.stringify(envelope))
  } catch {
    throw new Error('草稿未落盘：浏览器存储不可用或已满')
  }
}

export async function loadDraft(
  passphrase: string,
  storage: Storage = window.localStorage,
): Promise<DraftPayload | null> {
  const raw = storage.getItem(DRAFT_KEY)
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  const decrypted = await open(passphrase, parsed, AAD_DRAFT)
  if (!isDraft(decrypted)) throw new Error('草稿格式无效')
  return {
    data: parseRentalData(decrypted.data, '草稿'),
    sourceSha: decrypted.sourceSha,
    sourceVersion: decrypted.sourceVersion,
  }
}

export function clearDraft(storage: Storage = window.localStorage): void {
  try {
    storage.removeItem(DRAFT_KEY)
  } catch {
    // 存储被禁用时无需处理
  }
}

export function buildSavePayload(data: RentalData, sourceSha: string): DraftPayload {
  return { data, sourceSha, sourceVersion: data.version }
}

export function shouldUseDraft(draft: Pick<DraftPayload, 'sourceVersion'>, remoteVersion: number): boolean {
  return draft.sourceVersion >= remoteVersion
}

function isDraft(value: unknown): value is DraftPayload {
  if (typeof value !== 'object' || value === null) return false
  const draft = value as Partial<DraftPayload>
  return (
    typeof draft.sourceSha === 'string' &&
    typeof draft.sourceVersion === 'number' &&
    typeof draft.data === 'object' &&
    draft.data !== null
  )
}
