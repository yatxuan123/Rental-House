import type { RentalData } from '../types'
import { parseRentalData, serializeRentalData } from './schema'

export const DEFAULT_REMOTE_URL =
  'https://raw.githubusercontent.com/yatxuan123/Rental-House/main/data/rental.json'
export const DEFAULT_LOCAL_DATA_URL = `${import.meta.env.BASE_URL}data/rental.json`

type FetchImpl = typeof fetch

export interface RemoteSnapshot {
  data: RentalData
  usedTokenFallback?: boolean
}

export interface SaveResult {
  sha: string
  version: number
}

const TOKEN_FALLBACK_STATUSES: ReadonlySet<number> = new Set([401, 403, 404])

export async function loadLocalSnapshot(
  localUrl = DEFAULT_LOCAL_DATA_URL,
  fetchImpl: FetchImpl = fetch,
): Promise<RentalData> {
  const response = await fetchImpl(localUrl, { cache: 'no-store' })
  if (!response.ok) throw new Error(`本地数据读取失败（HTTP ${response.status}）`)
  const raw: unknown = await response.json()
  return parseOrThrow(raw, '本地')
}

export async function loadRemoteSnapshot(
  remoteUrl = DEFAULT_REMOTE_URL,
  fetchImpl: FetchImpl = fetch,
  token = '',
): Promise<RemoteSnapshot> {
  const trimmed = token.trim()
  const anonymous = await fetchSnapshotResponse(remoteUrl, fetchImpl, '')
  if (!trimmed || anonymous.ok || !TOKEN_FALLBACK_STATUSES.has(anonymous.status)) {
    return { data: await readSnapshotResponse(anonymous) }
  }
  const authorized = await fetchSnapshotResponse(remoteUrl, fetchImpl, trimmed)
  return { data: await readSnapshotResponse(authorized), usedTokenFallback: true }
}

/**
 * 远端版本号更大才采用，避免 404 返回的空数据覆盖构建快照。
 */
export function pickFresher(local: RentalData, remote: RentalData): RentalData {
  return remote.version > local.version ? remote : local
}

export async function saveRemoteSnapshot(
  data: RentalData,
  token: string,
  options: {
    remoteUrl?: string
    fetchImpl?: FetchImpl
    expectedVersion?: number
  } = {},
): Promise<SaveResult> {
  const { remoteUrl = DEFAULT_REMOTE_URL, fetchImpl = fetch, expectedVersion } = options
  if (!token.trim()) throw new Error('请先配置 GitHub Token')

  const apiUrl = toContentsApiUrl(remoteUrl)
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  }

  const currentResponse = await fetchImpl(apiUrl, { headers })
  if (currentResponse.status === 401) throw new Error('GitHub Token 无效')
  if (currentResponse.status === 403) throw new Error(`GitHub 拒绝写入：${await githubMessage(currentResponse)}`)
  if (!currentResponse.ok && currentResponse.status !== 404) {
    throw new Error(`GitHub 文件读取失败（HTTP ${currentResponse.status}）`)
  }
  const current: unknown = currentResponse.status === 404 ? null : await currentResponse.json()
  const sha = readSha(current)
  const currentVersion = readVersion(current)

  if (expectedVersion !== undefined && currentVersion !== expectedVersion) {
    throw new Error(
      `版本冲突：GitHub 上是 v${currentVersion}，本地是 v${expectedVersion}。请先读取最新数据再保存。`,
    )
  }

  const nextVersion = currentVersion + 1
  const payload = { ...data, version: nextVersion, updatedAt: new Date().toISOString().slice(0, 10) }
  const body = JSON.stringify({
    message: 'chore: 更新租房数据',
    content: encodeBase64(serializeRentalData(payload)),
    branch: 'main',
    ...(sha ? { sha } : {}),
  })
  const response = await fetchImpl(apiUrl, { method: 'PUT', headers, body })
  if (response.status === 401) throw new Error('GitHub Token 无效')
  if (response.status === 403) throw new Error(`GitHub 拒绝写入：${await githubMessage(response)}`)
  if (response.status === 409) throw new Error('GitHub 文件已被其他操作更新，请重新读取后再保存')
  if (!response.ok) throw new Error(`GitHub 保存失败（HTTP ${response.status}）`)
  const saved: unknown = await response.json()
  const newSha = isRecord(saved) && isRecord(saved.content) ? readSha(saved.content) : ''
  if (!newSha) throw new Error('GitHub 返回了无效的保存结果')
  return { sha: newSha, version: nextVersion }
}

function parseOrThrow(raw: unknown, source: string): RentalData {
  return parseRentalData(raw, source)
}

function fetchSnapshotResponse(
  remoteUrl: string,
  fetchImpl: FetchImpl,
  token: string,
): Promise<Response> {
  return fetchImpl(toContentsApiUrl(remoteUrl), {
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })
}

async function readSnapshotResponse(response: Response): Promise<RentalData> {
  if (response.status === 404) {
    throw new Error('GitHub 上还没有数据文件，请先保存一次')
  }
  if (response.status === 401) throw new Error('GitHub Token 无效')
  if (response.status === 403) throw new Error(`GitHub 拒绝读取：${await githubMessage(response)}`)
  if (!response.ok) throw new Error(`远程数据读取失败（HTTP ${response.status}）`)
  const raw: unknown = await response.json()
  const content = isRecord(raw) ? raw.content : undefined
  if (typeof content !== 'string' || !content.trim()) throw new Error('远程 JSON 格式无效')
  let parsed: unknown
  try {
    parsed = JSON.parse(decodeBase64(content))
  } catch {
    throw new Error('远程 JSON 格式无效')
  }
  return parseOrThrow(parsed, '远程')
}

function readSha(value: unknown): string {
  if (!isRecord(value)) return ''
  return typeof value.sha === 'string' ? value.sha : ''
}

function readVersion(value: unknown): number {
  if (!isRecord(value) || typeof value.content !== 'string' || !value.content.trim()) return 0
  try {
    const parsed: unknown = JSON.parse(decodeBase64(value.content))
    if (!isRecord(parsed)) return 1
    return typeof parsed.version === 'number' && Number.isInteger(parsed.version) && parsed.version > 0
      ? parsed.version
      : 1
  } catch {
    throw new Error('GitHub 数据版本号无效，请先读取最新数据后再保存')
  }
}

function toContentsApiUrl(remoteUrl: string): string {
  const match = remoteUrl.match(
    /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/,
  )
  if (!match) throw new Error('远程地址必须是 raw.githubusercontent.com 的 JSON 地址')
  const [, owner, repo, branch, filePath] = match
  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/')
  // 时间戳参数绕开 Contents API 的 60 秒共享缓存
  return `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}&_=${Date.now()}`
}

function encodeBase64(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function decodeBase64(value: string): string {
  const binary = atob(value.replace(/\s/g, ''))
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

async function githubMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json()
    if (isRecord(body) && typeof body.message === 'string') return body.message
  } catch {
    // 非 JSON 错误响应时退回状态码
  }
  return `HTTP ${response.status}`
}
