import {fileURLToPath} from 'node:url'
import {createServer} from 'vite'
import {z} from 'zod'

const ERROR_EXIT = 4

const ModuleSchema = z.object({
  runS01Driver: z.custom<(args: readonly string[]) => Promise<number>>((value) => typeof value === 'function'),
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
    const loaded = ModuleSchema.parse(await server.ssrLoadModule('/src/s01/driver/cli.ts'))
    return await loaded.runS01Driver(args)
  } catch (error) {
    process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`)
    return ERROR_EXIT
  } finally {
    await server.close()
  }
}

process.exitCode = await main(process.argv.slice(2))
