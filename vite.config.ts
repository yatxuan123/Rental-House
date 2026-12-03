import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// 只发布模拟数据；真实数据以加密文件形式放在 GitHub，不在构建产物里。
const demoFile = resolve(process.cwd(), 'data/demo.json')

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
  base: '/Rental-House/',
  plugins: [react(), rentalDataPlugin()],
  server: { host: false },
  preview: { host: false },
})
