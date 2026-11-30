import {fileURLToPath} from 'node:url'
import {createServer} from 'vite'
import {z} from 'zod'

const ModuleSchema = z.object({
  runX03: z.custom<
    (args: readonly string[], io: {out: (text: string) => void; err: (text: string) => void}) => Promise<number>
  >((value) => typeof value === 'function'),
})

async function main(args: readonly string[]): Promise<number> {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'error',
    server: {middlewareMode: true, hmr: false, watch: null, ws: false},
    appType: 'custom',
    optimizeDeps: {noDiscovery: true},
  })
  try {
    const loaded = ModuleSchema.parse(await server.ssrLoadModule('/src/x03/cli.ts'))
    const io = {out: (text: string) => process.stdout.write(text), err: (text: string) => process.stderr.write(text)}
    return await loaded.runX03(args, io)
  } finally {
    await server.close()
  }
}

process.exitCode = await main(process.argv.slice(2))
