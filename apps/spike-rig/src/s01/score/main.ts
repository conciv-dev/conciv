import {fileURLToPath} from 'node:url'
import {createServer} from 'vite'
import {z} from 'zod'

const ModuleSchema = z.object({
  runScore: z.custom<(args: readonly string[]) => Promise<number>>((value) => typeof value === 'function'),
})

async function main(args: readonly string[]): Promise<number> {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'error',
    server: {middlewareMode: true, hmr: false, watch: null, ws: false},
    appType: 'custom',
    optimizeDeps: {noDiscovery: true},
  })
  try {
    const loaded = ModuleSchema.parse(await server.ssrLoadModule('/src/s01/score/cli.ts'))
    return await loaded.runScore(args)
  } finally {
    await server.close()
  }
}

const ERROR_EXIT = 4

async function guarded(args: readonly string[]): Promise<number> {
  try {
    return await main(args)
  } catch (error) {
    process.stderr.write(`ERROR\n  ${error instanceof Error ? error.message : String(error)}\n`)
    return ERROR_EXIT
  }
}

process.exitCode = await guarded(process.argv.slice(2))
