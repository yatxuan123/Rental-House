import { readFileSync, openSync, writeSync, closeSync, existsSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { AAD_DATA, open, seal } from '../src/crypto/envelope.ts'
import { MIN_PASSPHRASE_UNITS, normalizePassphrase } from '../src/crypto/normalize.ts'

function parseArgs(argv) {
  const args = { input: '', output: '', passphrase: '', random: false }
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    const value = argv[index + 1]
    if (flag === '--in') {
      args.input = value ?? ''
      index += 1
    } else if (flag === '--out') {
      args.output = value ?? ''
      index += 1
    } else if (flag === '--passphrase') {
      args.passphrase = value ?? ''
      index += 1
    } else if (flag === '--random') {
      args.random = true
    }
  }
  return args
}

function randomPassphrase() {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function askPassphrase() {
  const rl = createInterface({ input: stdin, output: stdout, terminal: true })
  try {
    const first = await rl.question('解锁口令（手动输入，留空则自动生成）：')
    if (!first) return ''
    const second = await rl.question('再输入一次确认：')
    if (first !== second) throw new Error('两次输入不一致')
    return first
  } finally {
    rl.close()
  }
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv)
  if (!args.input || !args.output) {
    console.error(
      '用法：node scripts/init-cipher.mjs --in <json> --out <enc.json> [--random | --passphrase <口令>]',
    )
    return 2
  }
  if (existsSync(args.output)) {
    console.error(`目标文件已存在，不会覆盖：${args.output}`)
    return 1
  }

  let payload
  try {
    payload = JSON.parse(readFileSync(args.input, 'utf8'))
  } catch {
    console.error('输入文件不是合法 JSON')
    return 1
  }
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.listings)) {
    console.error('输入文件缺少 listings 数组，疑似不是租房数据')
    return 1
  }

  let passphrase = args.passphrase
  let generated = ''
  if (!passphrase && args.random) {
    generated = randomPassphrase()
    passphrase = generated
  } else if (!passphrase) {
    passphrase = await askPassphrase()
    if (!passphrase) {
      generated = randomPassphrase()
      passphrase = generated
    }
  }

  const manualUnits = Array.from(passphrase).length
  normalizePassphrase(passphrase)
  const envelope = await seal(passphrase, payload, AAD_DATA)
  if (JSON.stringify(await open(passphrase, envelope, AAD_DATA)) !== JSON.stringify(payload)) {
    console.error('回读校验失败，未写入任何文件')
    return 1
  }

  const fd = openSync(args.output, 'wx')
  try {
    writeSync(fd, JSON.stringify(envelope, null, 2) + '\n')
  } finally {
    closeSync(fd)
  }

  console.log(`已写入 ${args.output}`)
  console.log(`格式 v${envelope.formatVersion}，PBKDF2 ${envelope.kdf.iterations} 次迭代`)
  if (generated) {
    console.log(`自动生成的口令（请立即存入密码管理器，丢失后旧数据无法恢复）：${generated}`)
  } else if (manualUnits < MIN_PASSPHRASE_UNITS) {
    console.log('提示：手动口令会补 0 到 32 字符，补零不增加安全性，建议改用随机口令或更长的口令。')
  }
  return 0
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().then((code) => process.exit(code))
}
