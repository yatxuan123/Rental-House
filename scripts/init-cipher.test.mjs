import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { AAD_DATA, open } from '../src/crypto/envelope.ts'

const script = fileURLToPath(new URL('./init-cipher.mjs', import.meta.url))
const dirs = []

function workdir() {
  const dir = mkdtempSync(join(tmpdir(), 'rental-init-'))
  dirs.push(dir)
  return dir
}

function sample() {
  return {
    version: 1,
    updatedAt: '2026-12-03',
    meta: { target: '', budgetMax: 1000, occupants: '', commuteLimitMinutes: 30, commuteNote: '' },
    requirements: [],
    listings: [{ id: 'demo-x', title: '示例房源', checks: [] }],
  }
}

afterEach(() => {
  dirs.length = 0
})

function run(args) {
  return execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', script, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

function runWithPassFile(input, out, passphrase, dir) {
  const file = join(dir, `pass-${Math.random().toString(36).slice(2)}.txt`)
  writeFileSync(file, passphrase)
  return run(['--in', input, '--out', out, '--passphrase-file', file])
}

describe('init-cipher', () => {
  it('随机口令模式可往返，且输出不含明文', async () => {
    const dir = workdir()
    const input = join(dir, 'in.json')
    const out = join(dir, 'out.json')
    writeFileSync(input, JSON.stringify(sample()))
    const stdout = run(['--in', input, '--out', out, '--random'])
    expect(stdout).toContain('已写入')
    expect(stdout).toContain('口令丢失后，旧数据无法恢复')

    const passphrase = stdout.match(/：([A-Za-z0-9_-]{43})\s*$/m)?.[1] ?? ''
    expect(passphrase).toMatch(/^[A-Za-z0-9_-]{43}$/)

    const raw = readFileSync(out, 'utf8')
    expect(raw).not.toContain('示例房源')
    const envelope = JSON.parse(raw)
    const decrypted = await open(passphrase, envelope, AAD_DATA)
    expect(decrypted.listings[0].title).toBe('示例房源')
  })

  it('目标已存在时拒绝覆盖', () => {
    const dir = workdir()
    const input = join(dir, 'in.json')
    const out = join(dir, 'out.json')
    writeFileSync(input, JSON.stringify(sample()))
    writeFileSync(out, 'keep-me')
    let code = 0
    try {
      runWithPassFile(input, out, 'abc', dir)
    } catch (error) {
      code = error.status
    }
    expect(code).toBe(1)
    expect(readFileSync(out, 'utf8')).toBe('keep-me')
  })

  it('手动口令自动补零，与补零后的口令等价', async () => {
    const dir = workdir()
    const input = join(dir, 'in.json')
    const out = join(dir, 'out.json')
    writeFileSync(input, JSON.stringify(sample()))
    runWithPassFile(input, out, 'a b', dir)
    const envelope = JSON.parse(readFileSync(out, 'utf8'))
    const padded = 'ab' + '0'.repeat(30)
    const decrypted = await open(padded, envelope, AAD_DATA)
    expect(decrypted.listings[0].title).toBe('示例房源')
  })

  it('非法输入不写文件', () => {
    const dir = workdir()
    const input = join(dir, 'in.json')
    const out = join(dir, 'out.json')
    writeFileSync(input, JSON.stringify({ hello: 'world' }))
    let code = 0
    try {
      runWithPassFile(input, out, 'abc', dir)
    } catch (error) {
      code = error.status
    }
    expect(code).toBe(1)
    expect(() => readFileSync(out, 'utf8')).toThrow()
  })

  it('口令文件归一后为空时拒绝，不进入交互也不生成随机口令', () => {
    const dir = workdir()
    const input = join(dir, 'in.json')
    const out = join(dir, 'out.json')
    writeFileSync(input, JSON.stringify(sample()))
    let code = 0
    try {
      runWithPassFile(input, out, ' \t\n　 ', dir)
    } catch (error) {
      code = error.status
    }
    expect(code).toBe(1)
    expect(() => readFileSync(out, 'utf8')).toThrow()
  })
})
