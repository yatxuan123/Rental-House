import type { RentalData } from '../types'
import { parseRentalData } from './schema'
import { AAD_DATA, open, seal } from '../crypto/envelope'

export const DEFAULT_REMOTE_URL =
  'https://raw.githubusercontent.com/yatxuan123/Rental-House/main/data/rental.enc.json'

type FetchImpl = typeof fetch

export class RemoteConflictError extends Error {}
export class RemoteAuthError extends Error {}
export class RemoteUnavailableError extends Error {}

export interface RemoteOptions {
  remoteUrl?: string
  fetchImpl?: FetchImpl
  token?: string
}

export interface LoadedRemote {
  data: RentalData
  sha: string
}

export interface SaveOptions {
  remoteUrl?: string
  fetchImpl?: FetchImpl
  expectedSha: string
}

export interface CreateOptions {
  remoteUrl?: string
  fetchImpl?: FetchImpl
}

export interface CreateResult extends SaveResult {
  data: RentalData
}

export interface SaveResult {
  sha: string
  version: number
}

export async function loadEncryptedRemote(
  passphrase: string,
  options: RemoteOptions = {},
): Promise<LoadedRemote> {
  const { remoteUrl = DEFAULT_REMOTE_URL, fetchImpl = fetch, token } = options
  let response: Response
  try {
    response = await githubRequest(remoteUrl, fetchImpl, token ?? '')
  } catch {
    throw new RemoteUnavailableError('无法连接 GitHub，请检查网络')
  }
  if (response.status === 404) throw new RemoteUnavailableError('GitHub 上还没有加密数据文件')
  if (response.status === 429 || isRateLimited(response)) {
    throw new RemoteUnavailableError('GitHub 请求被限流，请稍后再试')
  }
  if (response.status >= 500) throw new RemoteUnavailableError(`GitHub 暂时不可用（HTTP ${response.status}）`)
  assertOk(response, '读取')
  const payload: unknown = await response.json()
  const sha = readSha(payload)
  const raw = parseContents(payload)
  const decrypted = await open(passphrase, raw, AAD_DATA)
  return { data: parseRentalData(decrypted, '远程'), sha }
}

export async function saveEncryptedRemote(
  passphrase: string,
  data: RentalData,
  token: string,
  options: SaveOptions,
): Promise<SaveResult> {
  const { remoteUrl = DEFAULT_REMOTE_URL, fetchImpl = fetch, expectedSha } = options
  if (!token.trim()) throw new RemoteAuthError('请先配置 GitHub Token')

  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  const apiUrl = toContentsApiUrl(remoteUrl)
  const current = await fetchImpl(apiUrl, { headers, cache: 'no-store' })
  if (current.status === 404) throw new RemoteConflictError('GitHub 上还没有数据文件，请先初始化')
  assertOk(current, '读取')
  const currentPayload: unknown = await current.json()
  const remoteSha = readSha(currentPayload)
  if (!remoteSha) throw new RemoteConflictError('远端文件缺少 sha，无法确认基线，请重新读取')
  if (remoteSha !== expectedSha) {
    throw new RemoteConflictError('远端数据已被更新，请先读取最新版本')
  }

  const nextVersion = data.version + 1
  const payload = {
    ...data,
    version: nextVersion,
    updatedAt: new Date().toISOString().slice(0, 10),
  }
  const envelope = await seal(passphrase, payload, AAD_DATA)
  const body = JSON.stringify({
    message: 'chore: 更新租房数据',
    content: encodeBase64(JSON.stringify(envelope, null, 2)),
    branch: 'main',
    ...(remoteSha ? { sha: remoteSha } : {}),
  })
  const response = await fetchImpl(apiUrl, { method: 'PUT', headers, body })
  if (response.status === 409) throw new RemoteConflictError('GitHub 拒绝了写入，请重新读取后再保存')
  assertOk(response, '保存')
  const saved: unknown = await response.json()
  const newSha = isRecord(saved) && isRecord(saved.content) ? readSha(saved.content) : ''
  if (!newSha) throw new Error('GitHub 返回了无效的保存结果')
  return { sha: newSha, version: nextVersion }
}

export async function createEncryptedRemote(
  passphrase: string,
  data: RentalData,
  token: string,
  options: CreateOptions = {},
): Promise<CreateResult> {
  const { remoteUrl = DEFAULT_REMOTE_URL, fetchImpl = fetch } = options
  if (!token.trim()) throw new RemoteAuthError('请先配置 GitHub Token')

  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  const apiUrl = toContentsApiUrl(remoteUrl)

  // 只有确认远端确实不存在时才允许创建，绝不覆盖；重定向可能把 404 变成假的“不存在”
  let current: Response
  try {
    current = await fetchImpl(apiUrl, { headers, cache: 'no-store', redirect: 'error' })
  } catch {
    throw new RemoteUnavailableError('无法确认远端状态，未创建任何文件')
  }
  if (current.status === 429 || isRateLimited(current)) {
    throw new RemoteUnavailableError('GitHub 请求被限流，未创建任何文件')
  }
  if (current.status >= 500) {
    throw new RemoteUnavailableError(`GitHub 暂时不可用（HTTP ${current.status}），未创建任何文件`)
  }
  if (current.ok) throw new RemoteConflictError('远端已有加密数据，请直接解锁；不会覆盖')
  if (current.status !== 404) assertOk(current, '检查')

  const payload = { ...data, updatedAt: new Date().toISOString().slice(0, 10) }
  const envelope = await seal(passphrase, payload, AAD_DATA)
  const body = JSON.stringify({
    message: 'chore: 初始化加密数据',
    content: encodeBase64(JSON.stringify(envelope, null, 2)),
    branch: 'main',
  })

  let response: Response
  try {
    response = await fetchImpl(apiUrl, { method: 'PUT', headers, body, redirect: 'error' })
  } catch {
    throw new RemoteUnavailableError('无法连接 GitHub，创建未完成')
  }
  // 422/409 通常表示检查之后文件已被别人创建
  if (response.status === 422 || response.status === 409) {
    throw new RemoteConflictError('远端已被创建或拒绝写入，请重新读取确认')
  }
  if (response.status === 429 || isRateLimited(response)) {
    throw new RemoteUnavailableError('GitHub 请求被限流，创建未完成')
  }
  assertOk(response, '创建')
  const saved: unknown = await response.json()
  const newSha = isRecord(saved) && isRecord(saved.content) ? readSha(saved.content) : ''
  if (!newSha) throw new Error('GitHub 返回了无效的创建结果')
  // 返回实际加密的快照，页面用它进入解锁态，避免本地日期与密文不一致
  return { sha: newSha, version: payload.version, data: payload }
}

function assertOk(response: Response, action: string): void {
  if (response.status === 401) throw new RemoteAuthError('GitHub Token 无效')
  if (response.status === 403) throw new RemoteAuthError('GitHub 拒绝了请求，请检查 Token 权限')
  if (!response.ok) throw new Error(`GitHub ${action}失败（HTTP ${response.status}）`)
}

// GitHub 限流用 403 + 余量为 0 表示，不能当成 Token 无权限而拒绝离线草稿
function isRateLimited(response: Response): boolean {
  return response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0'
}

function githubRequest(remoteUrl: string, fetchImpl: FetchImpl, token: string): Promise<Response> {
  return fetchImpl(toContentsApiUrl(remoteUrl), {
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      ...(token.trim() ? { Authorization: `Bearer ${token.trim()}` } : {}),
    },
  })
}

function parseContents(payload: unknown): unknown {
  const content = isRecord(payload) ? payload.content : undefined
  if (typeof content !== 'string' || !content.trim()) throw new Error('远程文件格式无效')
  try {
    return JSON.parse(decodeBase64(content))
  } catch {
    throw new Error('远程文件格式无效')
  }
}

function readSha(value: unknown): string {
  if (!isRecord(value)) return ''
  return typeof value.sha === 'string' ? value.sha : ''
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
