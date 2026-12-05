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

interface RemoteSnapshot {
  envelope: unknown
  sha: string
}

export async function loadEncryptedRemote(
  passphrase: string,
  options: RemoteOptions = {},
): Promise<LoadedRemote> {
  const { remoteUrl = DEFAULT_REMOTE_URL, fetchImpl = fetch, token = '' } = options
  const trimmedToken = token.trim()
  // 匿名 Contents API 只有 60 次/小时，很容易把解锁卡在限流上。
  // 未配置 Token 时先读 raw CDN（不计入 API 配额），失败再退回 Contents API；
  // 配置了 Token 时反过来，用带鉴权的 Contents API 拿最新的 sha 与内容。
  const remote = trimmedToken
    ? await readWithFallback(
        () => readContentsRemote(remoteUrl, fetchImpl, trimmedToken),
        () => readRawRemote(remoteUrl, fetchImpl),
      )
    : await readWithFallback(
        () => readRawRemote(remoteUrl, fetchImpl),
        () => readContentsRemote(remoteUrl, fetchImpl),
      )
  const decrypted = await open(passphrase, remote.envelope, AAD_DATA)
  return { data: parseRentalData(decrypted, '远程'), sha: remote.sha }
}

async function readWithFallback(
  primary: () => Promise<RemoteSnapshot>,
  fallback: () => Promise<RemoteSnapshot>,
): Promise<RemoteSnapshot> {
  try {
    return await primary()
  } catch (error) {
    // 只有网络、服务或凭据不可用才换通道；格式问题换通道也无济于事
    if (!(error instanceof RemoteUnavailableError) && !(error instanceof RemoteAuthError)) {
      throw error
    }
    return fallback()
  }
}

// raw.githubusercontent.com 直接返回文件字节，不计入 Contents API 的匿名配额
async function readRawRemote(remoteUrl: string, fetchImpl: FetchImpl): Promise<RemoteSnapshot> {
  let response: Response
  try {
    response = await fetchImpl(withCacheBuster(remoteUrl), { cache: 'no-store' })
  } catch {
    throw new RemoteUnavailableError('无法连接 GitHub，请检查网络')
  }
  if (response.status === 404) throw new RemoteUnavailableError('GitHub 上还没有加密数据文件')
  if (response.status === 429 || isRateLimited(response)) {
    throw new RemoteUnavailableError('GitHub 请求被限流，请稍后再试')
  }
  if (response.status >= 500) throw new RemoteUnavailableError(`GitHub 暂时不可用（HTTP ${response.status}）`)
  if (!response.ok) throw new RemoteUnavailableError(`GitHub 读取失败（HTTP ${response.status}）`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  return { envelope: parseJsonBytes(bytes), sha: await gitBlobSha(bytes) }
}

async function readContentsRemote(
  remoteUrl: string,
  fetchImpl: FetchImpl,
  token = '',
): Promise<RemoteSnapshot> {
  let response: Response
  try {
    response = await githubRequest(remoteUrl, fetchImpl, token)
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
  const bytes = parseContents(payload)
  return { envelope: parseJsonBytes(bytes), sha: readSha(payload) || (await gitBlobSha(bytes)) }
}

// Git 的 blob sha：sha1("blob <字节数>\0" + 内容)，与 Contents API 返回的 sha 相同
async function gitBlobSha(bytes: Uint8Array): Promise<string> {
  const header = new TextEncoder().encode(`blob ${bytes.byteLength}\0`)
  const buffer = new Uint8Array(header.byteLength + bytes.byteLength)
  buffer.set(header)
  buffer.set(bytes, header.byteLength)
  const digest = await crypto.subtle.digest('SHA-1', buffer)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function withCacheBuster(url: string): string {
  const separator = url.includes('?') ? '&' : '?'
  // raw CDN 也会缓存约 5 分钟，加时间戳避免读到刚保存前的旧密文
  return `${url}${separator}_=${Date.now()}`
}

function parseJsonBytes(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new Error('远程文件格式无效')
  }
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

function parseContents(payload: unknown): Uint8Array {
  const content = isRecord(payload) ? payload.content : undefined
  if (typeof content !== 'string' || !content.trim()) throw new Error('远程文件格式无效')
  try {
    return decodeBase64(content)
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

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value.replace(/\s/g, ''))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
