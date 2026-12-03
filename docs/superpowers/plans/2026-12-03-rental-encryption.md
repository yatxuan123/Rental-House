# 租房数据加密 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 公开页面默认只展示模拟数据；用解锁口令在浏览器本地解密 GitHub 上的密文并开放编辑，保存时再用 GitHub Token 提交新密文。

**Architecture:** 口令先归一（去全部空白、补 `0` 到 32 字符），经 PBKDF2-SHA-256 派生 32 字节密钥，再用 AES-256-GCM 加密封包。远端只存信封 JSON；草稿也是信封，存 localStorage。解锁态、草稿、冲突全部收敛到 store 的显式状态机。

**Tech Stack:** Vite 6、React 19、TypeScript、Vitest、Node 22 `node:crypto`（离线初始化脚本）、Web Crypto（浏览器）。

**Spec:** `docs/rental-encryption/01-设计方案.md`、`02-验收文档.md`、`03-开发流程.md`

## Global Constraints

- 口令归一：去掉全部 Unicode 空白（不分位置）→ 为空则拒绝 → 不足 32 个 Unicode 字符末尾补 `0` → 超过 32 不截断 → UTF-8 交给 PBKDF2。
- PBKDF2-SHA-256，默认迭代 600000，允许区间 100000–2000000；盐 16 字节；nonce 12 字节；GCM 标签 128 位。
- 信封固定字段 `formatVersion` / `kdf{name,iterations,salt}` / `nonce` / `ciphertext`，其中二进制一律不带填充的 Base64URL。
- AAD：远端数据 `rental-data-v1`，本地草稿 `rental-draft-v1`。
- 口令、Token、真实明文不得写入 localStorage、URL、日志、源码、构建配置。
- 只能显式保存；无基线不得创建远端文件；`sha` 不一致不得 PUT。
- 现有房源/需求编辑、筛选、排序、双端布局不回归；中文与 emoji 往返一致。

## Files

| 文件 | 职责 |
|---|---|
| `src/crypto/normalize.ts` / `.test.ts` | 口令归一、随机口令生成 |
| `src/crypto/envelope.ts` / `.test.ts` | 加密封包、格式与 KDF 参数校验、AAD 区分 |
| `data/demo.json` | 完全虚构的模拟数据 |
| `src/lib/sync.ts` / `.test.ts` | Contents API 读取信封、带 sha 保存 |
| `src/lib/drafts.ts` / `.test.ts` | 加密草稿读写、内存 Token |
| `src/state/lockMachine.ts` / `.test.ts` | 纯状态迁移（模拟/解锁/离线/冲突/锁定） |
| `src/state/store.tsx` | 接入状态机与真实 IO |
| `src/components/LockBar.tsx` | 解锁、锁定、Token、保存 UI |
| `src/App.tsx`、`src/styles.css` | 模拟数据提示、锁定态入口 |
| `scripts/init-cipher.mjs` / `.test.ts` | 离线初始化工具 |
| `vite.config.ts`、`.github/workflows/deploy.yml`、`README.md` | 只发布模拟数据与密文 |

## Review Focus

- 口令只含零宽字符或不可见空白时，`trim` 后不为空但视觉为空 → 归一必须拒绝。
- 信封里 `iterations` 被改成 10^9 时，页面必须拒绝而不是卡死。
- 模拟数据请求失败时，页面必须给出可重试的提示，而不是白屏。
- 保存时先校验 `sha` 再 PUT，但 PUT 仍可能 409 → 冲突提示必须保留草稿。
- localStorage 写满或禁用时，编辑必须提示「草稿未落盘」，不能静默丢弃。

---

### Task 1: 口令归一与随机口令

**Files:**
- Create: `src/crypto/normalize.ts`, `src/crypto/normalize.test.ts`

**Interfaces:**
- Produces: `normalizePassphrase(raw: string): string`（失败抛 `Error`）；`generatePassphrase(): string`；`MIN_PASSPHRASE_UNITS = 32`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import { generatePassphrase, normalizePassphrase } from './normalize'

describe('normalizePassphrase', () => {
  it('去掉全部空白（含 U+3000 与换行）', () => {
    expect(normalizePassphrase(' a b　c\n')).toBe('abc' + '0'.repeat(29))
  })
  it('中间空白也去掉，a b 与 ab 归一相同', () => {
    expect(normalizePassphrase('a b')).toBe(normalizePassphrase('ab'))
  })
  it('去空白后为空则拒绝', () => {
    expect(() => normalizePassphrase(' \t\n　 ')).toThrow('口令不能为空')
  })
  it('只有零宽字符视为空', () => {
    expect(() => normalizePassphrase('​‌')).toThrow('口令不能为空')
  })
  it('超过 32 个字符不截断', () => {
    expect(normalizePassphrase('x'.repeat(40))).toBe('x'.repeat(40))
  })
  it('按 Unicode 字符计数，emoji 算 1 个', () => {
    expect([...normalizePassphrase('🙂')].length).toBe(32)
  })
})

describe('generatePassphrase', () => {
  it('生成 43 个 Base64URL 字符且两次不同', () => {
    const a = generatePassphrase()
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(a).not.toBe(generatePassphrase())
  })
})
```

- [ ] **Step 2: 运行确认失败** — `pnpm vitest run src/crypto/normalize.test.ts`，预期模块不存在。

- [ ] **Step 3: 实现**

`normalizePassphrase` 用 `raw.replace(/\s+/gu, '')` 去空白，再剔除零宽字符（`​`–`‍`、`﻿`）。剩余若为空抛 `口令不能为空`。按 `Array.from` 计长度，不足 32 补 `'0'`。`generatePassphrase` 用 `crypto.getRandomValues(new Uint8Array(32))` 转无填充 Base64URL。

- [ ] **Step 4: 运行通过** — `pnpm vitest run src/crypto/normalize.test.ts`，预期 8 个通过。

- [ ] **Step 5: 提交**

```bash
git add src/crypto/normalize.ts src/crypto/normalize.test.ts
git commit -m "feat(crypto): 口令归一与随机口令生成"
```

---

### Task 2: 加密封包

**Files:**
- Create: `src/crypto/envelope.ts`, `src/crypto/envelope.test.ts`

**Interfaces:**
- Consumes: `normalizePassphrase`
- Produces: `seal(passphrase: string, payload: unknown, aad: string): Promise<Envelope>`；`open(passphrase: string, envelope: unknown, aad: string): Promise<unknown>`；`parseEnvelope(raw: unknown): Envelope`；类型 `Envelope`、常量 `DEFAULT_ITERATIONS = 600000`、`AAD_DATA = 'rental-data-v1'`、`AAD_DRAFT = 'rental-draft-v1'`

可注入迭代次数以便测试：`seal(passphrase, payload, aad, iterations = DEFAULT_ITERATIONS)`。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest'
import { AAD_DATA, AAD_DRAFT, open, parseEnvelope, seal } from './envelope'

const fast = 100000

describe('envelope', () => {
  it('往返保留中文与 emoji', async () => {
    const payload = { note: '两室一厅 🏠', n: 1 }
    const env = await seal('abc', payload, AAD_DATA, fast)
    expect(await open('abc', env, AAD_DATA)).toEqual(payload)
  })
  it('不同 nonce，同一明文两次密文不同', async () => {
    const a = await seal('abc', { x: 1 }, AAD_DATA, fast)
    const b = await seal('abc', { x: 1 }, AAD_DATA, fast)
    expect(a.nonce).not.toBe(b.nonce)
    expect(a.ciphertext).not.toBe(b.ciphertext)
  })
  it('错误口令返回可识别错误', async () => {
    const env = await seal('abc', { x: 1 }, AAD_DATA, fast)
    await expect(open('abd', env, AAD_DATA)).rejects.toThrow('口令错误或数据已损坏')
  })
  it('AAD 不匹配时拒绝', async () => {
    const env = await seal('abc', { x: 1 }, AAD_DATA, fast)
    await expect(open('abc', env, AAD_DRAFT)).rejects.toThrow('口令错误或数据已损坏')
  })
  it('迭代次数越界拒绝且不执行', () => {
    expect(() => parseEnvelope({ formatVersion: 1, kdf: { name: 'PBKDF2-SHA-256', iterations: 1e9, salt: 'AAAA' }, nonce: 'AAAA', ciphertext: 'AAAA' })).toThrow('迭代次数超出允许范围')
  })
  it('盐或 nonce 长度不对时拒绝', () => {
    expect(() => parseEnvelope({ formatVersion: 1, kdf: { name: 'PBKDF2-SHA-256', iterations: fast, salt: 'AA' }, nonce: 'AAAA', ciphertext: 'AAAA' })).toThrow('格式无效')
  })
  it('formatVersion 不是 1 时拒绝', () => {
    expect(() => parseEnvelope({ formatVersion: 2 })).toThrow('不支持的数据格式')
  })
})
```

- [ ] **Step 2: 运行确认失败** — `pnpm vitest run src/crypto/envelope.test.ts`。

- [ ] **Step 3: 实现**

```ts
export interface Envelope {
  formatVersion: 1
  kdf: { name: 'PBKDF2-SHA-256'; iterations: number; salt: string }
  nonce: string
  ciphertext: string
}
export function parseEnvelope(raw: unknown): Envelope
export function seal(passphrase: string, payload: unknown, aad: string, iterations?: number): Promise<Envelope>
export function open(passphrase: string, envelope: unknown, aad: string): Promise<unknown>
```

`parseEnvelope` 校验 `formatVersion === 1`、`kdf.name`、`iterations` 为整数且在 `[100000, 2000000]`、盐解码后 16 字节、nonce 12 字节、`ciphertext` 非空。`seal` 用 `crypto.subtle.importKey('raw', utf8(normalizePassphrase), 'PBKDF2', false, ['deriveKey'])`，`deriveKey` 到 AES-GCM，`encrypt` 时 AAD 传 UTF-8 编码。`open` 中 `OperationError` 统一转成 `口令错误或数据已损坏`。

- [ ] **Step 4: 运行通过** — `pnpm vitest run src/crypto/envelope.test.ts`，预期 7 个通过。

- [ ] **Step 5: 提交**

```bash
git add src/crypto/envelope.ts src/crypto/envelope.test.ts
git commit -m "feat(crypto): AES-GCM 加密封包与参数校验"
```

---

### Task 3: 模拟数据与移除明文快照

**Files:**
- Create: `data/demo.json`
- Modify: `vite.config.ts`
- Modify: `src/lib/schema.ts`（新增 `parseDemoData` 复用校验）

**Interfaces:**
- Produces: `parseDemoData(raw: unknown): RentalData`；构建产物含 `data/demo.json`，不含 `data/rental.json`

- [ ] **Step 1: 写模拟数据**

完全虚构：6 套房源、12 条需求，小区名使用「示例花园」「样例公寓」等，链接留空或指向 `https://example.com/`，备注写「模拟数据」。结构必须通过现有 `parseRentalData`。

- [ ] **Step 2: 写失败测试**

```ts
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseDemoData } from './schema'

describe('parseDemoData', () => {
  it('模拟数据可解析且不含真实房源', () => {
    const raw = JSON.parse(readFileSync(resolve(__dirname, '../../data/demo.json'), 'utf8'))
    const data = parseDemoData(raw)
    expect(data.listings.length).toBeGreaterThanOrEqual(6)
    expect(data.listings.every((l) => !l.source.url.includes('fang.com'))).toBe(true)
  })
})
```

- [ ] **Step 3: 运行确认失败**。

- [ ] **Step 4: 实现**

`parseDemoData` 直接调用 `parseRentalData(raw, '模拟数据')`。`vite.config.ts` 把中间件与 `emitFile` 目标从 `data/rental.json` 改为 `data/demo.json`，并断言 `readFileSync` 只读该文件。

- [ ] **Step 5: 验证构建产物**

Run: `pnpm build && ls dist/data`
Expected: 只有 `demo.json`。

- [ ] **Step 6: 提交**

```bash
git add data/demo.json src/lib/schema.ts src/lib/schema.test.ts vite.config.ts
git commit -m "feat: 用模拟数据替换明文构建快照"
```

---

### Task 4: Contents API 读取与保存密文

**Files:**
- Create: `src/lib/sync.ts`, `src/lib/sync.test.ts`
- Delete: `src/lib/remote.ts`, `src/lib/remote.test.ts`

**Interfaces:**
- Consumes: `Envelope`, `open`, `seal`, `AAD_DATA`；`parseRentalData`
- Produces:
  - `DEFAULT_REMOTE_URL = 'https://raw.githubusercontent.com/yatxuan123/Rental-House/main/data/rental.enc.json'`
  - `loadEncryptedRemote(passphrase: string, opts?: { remoteUrl?, fetchImpl?, token? }): Promise<{ data: RentalData; sha: string }>`
  - `saveEncryptedRemote(passphrase: string, data: RentalData, token: string, opts: { remoteUrl?, fetchImpl?, expectedSha: string }): Promise<{ sha: string; version: number }>`
  - `class RemoteConflictError extends Error`
  - `class RemoteAuthError extends Error`

- [ ] **Step 1: 写失败测试**

用构造的 `fetchImpl` 返回 Contents API 形状的响应（`{ sha, content: base64(信封 JSON) }`）。

```ts
it('读取后返回解密数据与 sha', async () => { /* 断言 data.listings 与 sha */ })
it('保存时先读 sha，不一致抛 RemoteConflictError 且不发 PUT', async () => {/* 计数 PUT 次数为 0 */})
it('保存提交体解码后是信封，不含明文', async () => {
  // 断言 body.content 解码后的 JSON 有 ciphertext，且不含 "示例花园"
})
it('PUT 返回 409 时抛 RemoteConflictError', async () => {/* */})
it('没有 Token 时抛出 RemoteAuthError', async () => {/* */})
```

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现**

保留现有 `toContentsApiUrl`、`encodeBase64`、`decodeBase64`、`githubMessage`（从 `remote.ts` 移入）。`loadEncryptedRemote` 匿名 GET，`JSON.parse` 后 `open`，再 `parseRentalData`。`saveEncryptedRemote`：Token 为空抛 `RemoteAuthError`；GET 当前文件取 `sha`；与 `expectedSha` 不同抛 `RemoteConflictError`；`seal(AAD_DATA)` 后 PUT，`sha` 一致；401/403 → `RemoteAuthError`，409 → `RemoteConflictError`。

- [ ] **Step 4: 运行通过**。

- [ ] **Step 5: 提交**

```bash
git add src/lib/sync.ts src/lib/sync.test.ts
git rm src/lib/remote.ts src/lib/remote.test.ts
git commit -m "feat(sync): 读取与保存加密数据"
```

---

### Task 5: 加密草稿与内存 Token

**Files:**
- Create: `src/lib/drafts.ts`, `src/lib/drafts.test.ts`
- Delete: `src/lib/storage.ts`

**Interfaces:**
- Produces:
  - `DRAFT_KEY = 'rental-draft-v2'`
  - `DraftPayload { data: RentalData; sourceSha: string; sourceVersion: number }`
  - `saveDraft(passphrase: string, payload: DraftPayload, storage?: Storage): Promise<void>`
  - `loadDraft(passphrase: string, storage?: Storage): Promise<DraftPayload | null>`
  - `clearDraft(storage?: Storage): void`
  - 不提供任何 Token 持久化函数

- [ ] **Step 1: 写失败测试**（用内存 `Storage` 实现）

```ts
it('草稿可按同一口令读回', async () => {})
it('换口令读草稿失败', async () => {})
it('草稿存储值不含明文与房源标题', async () => {})
it('存储写入抛错时 saveDraft 抛出，供 UI 提示未落盘', async () => {})
it('旧键 rental-draft-v1 不被读取', async () => {})
```

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现**：`JSON.stringify(await seal(passphrase, payload, AAD_DRAFT))` 写入 `DRAFT_KEY`；读取时 `open` 并校验 `data` 能过 `parseRentalData`，失败返回 `null` 或抛出可识别错误。

- [ ] **Step 4: 运行通过**。

- [ ] **Step 5: 提交**

```bash
git add src/lib/drafts.ts src/lib/drafts.test.ts
git rm src/lib/storage.ts
git commit -m "feat: 加密草稿存储与内存凭据"
```

---

### Task 6: 锁定状态机

**Files:**
- Create: `src/state/lockMachine.ts`, `src/state/lockMachine.test.ts`

**Interfaces:**
- Produces:

```ts
export type LockPhase = 'demo' | 'unlocking' | 'unlocked' | 'offline' | 'conflict' | 'locked-error'
export interface LockState {
  phase: LockPhase
  data: RentalData | null
  sourceSha: string
  dirty: boolean
  message: string
  requestSeq: number
}
export type LockEvent =
  | { type: 'UNLOCK_START' }
  | { type: 'UNLOCK_OK'; data: RentalData; sha: string }
  | { type: 'UNLOCK_OFFLINE'; data: RentalData; sha: string }
  | { type: 'UNLOCK_FAIL'; message: string }
  | { type: 'LOCK' }
  | { type: 'EDIT'; data: RentalData }
  | { type: 'SAVED'; data: RentalData; sha: string }
  | { type: 'CONFLICT'; message: string }
export function createLockState(): LockState
export function reduceLock(state: LockState, event: LockEvent): LockState
```

- [ ] **Step 1: 写失败测试**

```ts
it('初始为 demo 且无数据', () => {})
it('UNLOCK_START 递增 requestSeq', () => {})
it('LOCK 后回到 demo，data 与 sourceSha 清空', () => {})
it('过期 UNLOCK_OK（requestSeq 较旧）被忽略', () => {})
it('EDIT 在 demo 态被忽略', () => {})
it('CONFLICT 保留 data 与 dirty', () => {})
it('UNLOCK_OFFLINE 标记 offline 且 dirty=false', () => {})
```

- [ ] **Step 2: 运行确认失败**。
- [ ] **Step 3: 实现纯函数**，不引入 React。
- [ ] **Step 4: 运行通过**。
- [ ] **Step 5: 提交**

```bash
git add src/state/lockMachine.ts src/state/lockMachine.test.ts
git commit -m "feat(state): 锁定状态机"
```

---

### Task 7: Store 接入

**Files:**
- Modify: `src/state/store.tsx`（整体替换）

**Interfaces:**
- Consumes: `loadDemoSnapshot`（Task 3，新增于 `src/lib/demo.ts`，直接 fetch `BASE_URL + data/demo.json`）、`loadEncryptedRemote`、`saveEncryptedRemote`、`saveDraft`、`loadDraft`、`reduceLock`
- Produces: `useStore()` 暴露 `{ demo, lock, token, unlock(passphrase), lock(), update(fn), save(), reload(), setToken, retryDemo }`

- [ ] **Step 1: 写 store 行为测试**（可只测导出的 `buildSavePayload`、`shouldUseDraft` 两个纯函数，避免 React 渲染成本；另测 `loadDemoSnapshot` 在 HTTP 500 时抛出可展示错误，供 `retryDemo` 使用）
- [ ] **Step 2: 实现**：Token 只放 `useState`；`unlock` 先 `UNLOCK_START`，成功后 `saveDraft`；`save` 用 `saveEncryptedRemote`，`RemoteConflictError` → `CONFLICT`；模拟数据加载失败进入 `demo-error` 并暴露 `retryDemo`。
- [ ] **Step 3: 运行 `pnpm test`**。
- [ ] **Step 4: 提交**

```bash
git add src/state/store.tsx src/lib/demo.ts src/state/store.test.ts
git commit -m "feat(state): 接入加密解锁与显式保存"
```

---

### Task 8: UI 与布局

**Files:**
- Create: `src/components/LockBar.tsx`
- Modify: `src/App.tsx`, `src/pages/ListingsPage.tsx`, `src/pages/RequirementsPage.tsx`, `src/styles.css`

**Interfaces:**
- Consumes: `useStore()`

- [ ] **Step 1: 实现 LockBar**

锁定态显示「模拟数据 · 输入口令解锁」与口令输入框；解锁态显示数据版本、sha 前 8 位、「锁定」「配置 Token」「保存到 GitHub」。无 Token 时保存按钮禁用并提示原因。

- [ ] **Step 2: App 增加提示**

`phase === 'demo'` 时页面顶部横幅：`当前显示模拟数据，未包含任何真实房源`。`offline` 时：`离线草稿，未核对远端`。`conflict` 时：`保存冲突，草稿已保留`。

- [ ] **Step 3: 编辑入口按 phase 禁用**

`demo` 态隐藏新增/编辑/删除与状态切换；列表与需求页其余功能保留。

- [ ] **Step 4: 非安全上下文禁止解锁**

`window.isSecureContext` 为 false 且主机不是 `localhost`/`127.0.0.1` 时，解锁按钮禁用并提示「请通过 HTTPS 访问后再解锁」，不发请求。

- [ ] **Step 5: 手工验证双端**

Run: `pnpm dev`，在 375px 与 1440px 检查：默认模拟数据、解锁、编辑、锁定后恢复模拟态。再用 `http://<局域网IP>:5199` 确认解锁被禁用。

- [ ] **Step 6: 提交**

```bash
git add src/components/LockBar.tsx src/App.tsx src/pages src/styles.css
git commit -m "feat(ui): 解锁入口与模拟数据提示"
```

---

### Task 9: 离线初始化工具

**Files:**
- Create: `scripts/init-cipher.mjs`, `scripts/init-cipher.test.mjs`

**Interfaces:**
- CLI: `node scripts/init-cipher.mjs --in <json> --out <enc.json> [--passphrase <str>]`
- 无 `--passphrase` 时交互式输入两遍；已有 `--out` 文件时报错退出码 1，不覆盖。

- [ ] **Step 1: 写测试**

```js
it('随机口令模式可往返', async () => {})
it('目标已存在时不覆盖', async () => {})
it('短口令自动补零，与补零后的口令等价', async () => {})
it('输出文件不含明文标题', async () => {})
```

- [ ] **Step 2: 实现**

复用 `src/crypto/envelope.ts` 的 `seal/open`（Node 22 全局 `crypto` 支持 `subtle`）。用 `fs.openSync(path, 'wx')` 保证不覆盖。打印到 stdout 的信息中不含口令与明文。

- [ ] **Step 3: 运行 `node --test scripts/init-cipher.test.mjs` 通过**。
- [ ] **Step 4: 提交**

```bash
git add scripts/init-cipher.mjs scripts/init-cipher.test.mjs
git commit -m "feat(tool): 离线初始化加密数据"
```

---

### Task 10: 文档、工作流与最终验收

**Files:**
- Modify: `README.md`, `.github/workflows/deploy.yml`, `docs/rental-encryption/02-验收文档.md`

- [ ] **Step 1: 更新 README**：解锁流程、初始化命令、Token 仅内存、发布前检查清单。
- [ ] **Step 2: 更新工作流注释与开发服务器监听范围**

`paths-ignore` 只匹配 `data/rental.enc.json`，改 `data/demo.json` 仍触发部署；`vite.config.ts` 的 `server.host` 改为 `false`（仅回环地址），`preview.host` 同样改为 `false`。

```yaml
paths-ignore:
  - 'data/rental.enc.json'
```

- [ ] **Step 3: 全量验证**

```bash
pnpm test
pnpm build
rg -n "rental\.json|rental-github-token|rental-draft-v1" src scripts || true
ls dist/data
```

Expected: 测试全绿；`dist/data` 只有 `demo.json`；源码无旧明文路径引用。

- [ ] **Step 4: 回填 02 文档实际结果**（E-01 至 E-18 本地部分）。
- [ ] **Step 5: 提交**

```bash
git add README.md .github/workflows/deploy.yml docs/rental-encryption/02-验收文档.md
git commit -m "docs: 加密流程与发布检查"
```

---

## 执行顺序说明

Task 1–2 无依赖可并行；Task 3 之后 Task 4–6 互不依赖；Task 7 依赖 3–6；Task 8 依赖 7；Task 9 依赖 2；Task 10 最后。真实数据迁移、推送与部署不在本计划内，需单独确认。
