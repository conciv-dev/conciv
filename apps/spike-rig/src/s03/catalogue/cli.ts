import {fileURLToPath} from 'node:url'
import {createServer} from 'vite'
import {z} from 'zod'

const ModuleSchema = z.object({
  runCatalogue: z.custom<(args: readonly string[]) => Promise<number>>((value) => typeof value === 'function'),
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
    const loaded = ModuleSchema.parse(await server.ssrLoadModule('/src/s03/catalogue/run.ts'))
    return await loaded.runCatalogue(args)
  } finally {
    await server.close()
  }
}

process.exitCode = await main(process.argv.slice(2))
