import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const dataFile = resolve(process.cwd(), 'data/rental.json')

function rentalDataPlugin() {
  return {
    name: 'rental-data',
    configureServer(server: { middlewares: { use: (path: string, handler: (req: unknown, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b: string) => void }, next: () => void) => void) => void } }) {
      server.middlewares.use('/data/rental.json', (_req, res, next) => {
        try {
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(readFileSync(dataFile, 'utf8'))
        } catch {
          next()
        }
      })
    },
    generateBundle(this: { emitFile: (asset: { type: 'asset'; fileName: string; source: string }) => void }) {
      this.emitFile({ type: 'asset', fileName: 'data/rental.json', source: readFileSync(dataFile, 'utf8') })
    },
  }
}

export default defineConfig({
  base: '/Rental-House/',
  plugins: [react(), rentalDataPlugin()],
  server: { host: true },
  preview: { host: true },
})
