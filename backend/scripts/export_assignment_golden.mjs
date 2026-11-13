import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

if (process.env.TZ !== 'UTC') throw new Error('run with TZ=UTC so the seed reads dates in UTC')

const web = createRequire(join(process.cwd(), 'package.json'))
const { createServer } = await import(pathToFileURL(web.resolve('vite')).href)
const server = await createServer({
  cacheDir: join(tmpdir(), 'titlecrm-goldens-vite'),
  appType: 'custom',
  logLevel: 'error',
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, ws: false, watch: null },
})
try {
  const here = fileURLToPath(new URL('./goldens/assignment.ts', import.meta.url))
  const { exportAssignment } = await server.ssrLoadModule(here)
  exportAssignment()
} finally {
  await server.close()
}
