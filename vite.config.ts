import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// 只把模拟数据打进构建产物；真实数据由页面从公开仓库的 data/rental.json 读取。
const demoFile = resolve(process.cwd(), 'data/demo.json')

const BASE_PATH = '/Rental-House/'

function rentalDataPlugin(): Plugin {
  return {
    name: 'rental-data',
    configureServer(server) {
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
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'data/demo.json', source: readFileSync(demoFile, 'utf8') })
    },
  }
}

export default defineConfig({
  base: BASE_PATH,
  plugins: [react(), rentalDataPlugin()],
  server: { host: false },
  preview: { host: false },
})
