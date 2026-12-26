import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'

export async function civoPreview(api) {
  const child = spawn(process.execPath, ['.output/server/index.mjs'], {
    env: { NODE_ENV: 'production', NITRO_HOST: '127.0.0.1', NITRO_PORT: '0', SHIBA_API_URL: api },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const stop = () => child.kill()
  process.once('exit', stop)
  const timeout = setTimeout(stop, 30000)
  try {
    const lines = createInterface({ input: child.stdout })
    for await (const line of lines) {
      const prefix = 'http://127.0.0.1:'
      const start = line.indexOf(prefix)
      if (start < 0) continue
      const url = new URL(line.slice(start).split(' ')[0])
      if (url.hostname !== '127.0.0.1' || !url.port) throw Error('Unexpected preview address')
      return {
        origin: url.origin,
        async close() {
          process.off('exit', stop)
          if (child.exitCode !== null || child.signalCode !== null) return
          const exited = once(child, 'exit')
          stop()
          await exited
        },
      }
    }
    throw Error('Civo preview failed to start. Run npm run build:civo first.')
  } catch (error) {
    process.off('exit', stop)
    stop()
    throw error
  } finally {
    clearTimeout(timeout)
  }
}
