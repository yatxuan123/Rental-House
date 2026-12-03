import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// 只发布模拟数据；真实数据以加密文件形式放在 GitHub，不在构建产物里。
const demoFile = resolve(process.cwd(), 'data/demo.json')

type Middlewares = {
  use: (
    path: string,
    handler: (req: { url?: string }, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b: string) => void }, next: () => void) => void,
  ) => void
}

const BASE_PATH = '/Rental-House/'

// 明文快照仍留作本机迁移源；开发与预览服务都不能把它当静态文件发出去
function blockLegacySnapshot() {
  const block = (_req: unknown, res: { statusCode: number; end: (b: string) => void }) => {
    res.statusCode = 404
    res.end('Not Found')
  }
  return {
    name: 'block-legacy-rental-json',
    configureServer(server: { middlewares: Middlewares }) {
      // 站点挂在 base 下，请求既可能带前缀也可能不带
      server.middlewares.use(`${BASE_PATH}data/rental.json`, block)
      server.middlewares.use('/data/rental.json', block)
    },
    configurePreviewServer(server: { middlewares: Middlewares }) {
      server.middlewares.use(`${BASE_PATH}data/rental.json`, block)
      server.middlewares.use('/data/rental.json', block)
    },
  }
}

function rentalDataPlugin() {
  return {
    name: 'rental-data',
    configureServer(server: { middlewares: { use: (path: string, handler: (req: unknown, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b: string) => void }, next: () => void) => void) => void } }) {
      server.middlewares.use('/data/demo.json', (_req, res, next) => {
        try {
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(readFileSync(demoFile, 'utf8'))
        } catch {
          next()
        }
      })
    },
    generateBundle(this: { emitFile: (asset: { type: 'asset'; fileName: string; source: string }) => void }) {
      this.emitFile({ type: 'asset', fileName: 'data/demo.json', source: readFileSync(demoFile, 'utf8') })
    },
  }
}

export default defineConfig({
  base: BASE_PATH,
  plugins: [react(), blockLegacySnapshot(), rentalDataPlugin()],
  server: { host: false },
  preview: { host: false },
})
