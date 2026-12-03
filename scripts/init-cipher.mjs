import { readFileSync, openSync, writeSync, closeSync, existsSync } from 'node:fs'
import { stdin, stdout } from 'node:process'
import { AAD_DATA, open, seal } from '../src/crypto/envelope.ts'
import { MIN_PASSPHRASE_UNITS, normalizePassphrase, passphraseUnits } from '../src/crypto/normalize.ts'
import { parseRentalData } from '../src/lib/schema.ts'

const USAGE =
  '用法：node scripts/init-cipher.mjs --in <json> --out <enc.json> [--random | --passphrase-file <路径>]'

function fail(message) {
  console.error(message)
  return 1
}

function parseArgs(argv) {
  const args = { input: '', output: '', passphrase: '', passphraseFromFile: false, random: false }
  const seen = new Set()
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    if (seen.has(flag)) throw new Error(`参数重复：${flag}`)
    seen.add(flag)
    if (flag === '--in' || flag === '--out' || flag === '--passphrase-file') {
      const value = argv[index + 1]
      if (!value || value.startsWith('--')) throw new Error(`${flag} 缺少取值`)
      index += 1
      if (flag === '--in') args.input = value
      if (flag === '--out') args.output = value
      if (flag === '--passphrase-file') {
        args.passphrase = readFileSync(value, 'utf8').trim()
        args.passphraseFromFile = true
      }
      continue
    }
    if (flag === '--random') {
      args.random = true
      continue
    }
    throw new Error(`未知参数：${flag}`)
  }
  if (args.random && args.passphrase) throw new Error('--random 与 --passphrase-file 不能同时使用')
  return args
}

function randomPassphrase() {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// 关闭终端回显，避免口令显示在屏幕上
function readSecret(prompt) {
  return new Promise((resolve, reject) => {
    stdout.write(prompt)
    const wasRaw = stdin.isRaw
    const wasFlowing = stdin.isPaused()
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    let value = ''
    const finish = (result, error) => {
      stdin.removeListener('data', onData)
      stdin.setRawMode(wasRaw)
      if (wasFlowing) stdin.pause()
      stdout.write('\n')
      if (error) reject(error)
      else resolve(result)
    }
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === '\u0003') return finish(null, new Error('已取消'))
        if (char === '\r' || char === '\n') return finish(value)
        if (char === '\u007f' || char === '\b') {
          value = Array.from(value).slice(0, -1).join('')
          continue
        }
        value += char
      }
    }
    stdin.on('data', onData)
  })
}

async function askPassphrase() {
  const first = await readSecret('解锁口令（手动输入，留空则自动生成）：')
  if (!first) return ''
  const second = await readSecret('再输入一次确认：')
  if (first !== second) throw new Error('两次输入不一致')
  return first
}

export async function main(argv = process.argv.slice(2)) {
  let args
  try {
    args = parseArgs(argv)
  } catch (error) {
    console.error(error instanceof Error ? error.message : '参数错误')
    console.error(USAGE)
    return 2
  }
  if (!args.input || !args.output) {
    console.error(USAGE)
    return 2
  }
  if (existsSync(args.output)) return fail(`目标文件已存在，不会覆盖：${args.output}`)

  let payload
  try {
    payload = JSON.parse(readFileSync(args.input, 'utf8'))
  } catch {
    return fail('输入文件不是合法 JSON')
  }
  try {
    // 用网页端同一套校验，避免迁移出网页读不了的数据
    parseRentalData(payload, '输入数据')
  } catch (error) {
    return fail(`输入数据未通过校验：${error instanceof Error ? error.message : '未知错误'}`)
  }

  let passphrase = args.passphrase
  let generated = ''
  if (args.passphraseFromFile && !passphrase) {
    // 显式给了口令文件却读不出内容，不能悄悄改成随机口令
    return fail('口令文件归一后为空，请写入有效口令')
  }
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

  let units
  try {
    normalizePassphrase(passphrase)
    units = passphraseUnits(passphrase)
  } catch (error) {
    return fail(error instanceof Error ? error.message : '口令无效')
  }

  const envelope = await seal(passphrase, payload, AAD_DATA)
  const roundTrip = await open(passphrase, envelope, AAD_DATA)
  try {
    parseRentalData(roundTrip, '回读数据')
  } catch {
    return fail('回读校验失败，未写入任何文件')
  }

  const fd = openSync(args.output, 'wx')
  try {
    writeSync(fd, JSON.stringify(envelope, null, 2) + '\n')
  } finally {
    closeSync(fd)
  }

  console.log(`已写入 ${args.output}`)
  console.log(`格式 v${envelope.formatVersion}，PBKDF2 ${envelope.kdf.iterations} 次迭代，密文 ${envelope.ciphertext.length} 字符`)
  if (generated) {
    // 口令只在这里输出一次；这是本机终端，不写日志文件
    console.log(`自动生成的口令：${generated}`)
    console.log('请立即存入密码管理器。口令丢失后，旧数据无法恢复。')
  } else if (units < MIN_PASSPHRASE_UNITS) {
    console.log(`提示：口令归一后只有 ${units} 个字符，会被补 0 到 32；补零不增加安全性，建议改用随机口令或更长的口令。`)
  }
  return 0
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().then((code) => process.exit(code))
}
