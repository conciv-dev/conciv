import {z} from 'zod'
import {log} from 'evlog'
import type {LoaderContext} from 'webpack'
import {preambleId, preamblePlugin} from '../core/preamble-id.js'

const Port = z.coerce.number().int().min(1).max(65535)
const Preamble = z.object({
  plugin: z
    .string()
    .regex(/\S/u)
    .refine((name) => name.isWellFormed()),
  source: z.string().regex(/\S/u).nullable().catch(null),
})
const Preambles = z.array(Preamble.nullable().catch(null))

function partitionPreambles(preambles: z.infer<typeof Preambles>) {
  const sources = new Map<string, string>()
  const skipped: (string | null)[] = []
  for (const preamble of preambles) {
    if (preamble === null) skipped.push(null)
    else if (preamble.source === null) skipped.push(preamble.plugin)
    else sources.set(preambleId(preamble.plugin, preamble.source), preamble.source)
  }
  return {sources, skipped}
}

function preambleSource(sources: ReadonlyMap<string, string>, query: string): string | undefined {
  const id = query.slice(1)
  const source = sources.get(id)
  if (source === undefined) {
    log.warn({
      message: 'the requested preamble is no longer available, so the page loads without it',
      action: 'unplugin',
      plugin: preamblePlugin(id),
      query,
    })
  }
  return source
}

async function readPreambles(port: number) {
  const response = await fetch(`http://127.0.0.1:${port}/preambles`, {
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return partitionPreambles(Preambles.parse(await response.json()))
}

async function readPreambleModule(query: string): Promise<string | undefined> {
  let port: number | undefined
  try {
    port = Port.parse(process.env.NEXT_PUBLIC_CONCIV_PORT)
    const {sources, skipped} = await readPreambles(port)
    if (query) return preambleSource(sources, query)
    if (skipped.length > 0) {
      log.warn({
        message: 'the page skipped plugin preambles with invalid entries or missing sources',
        action: 'unplugin',
        port,
        plugins: skipped,
        count: skipped.length,
      })
    }
    return Array.from(sources.keys(), (id) => `import ${JSON.stringify(`./conciv-preambles.js?${id}`)}`).join('\n')
  } catch (cause) {
    log.warn({
      message: 'the engine could not say which plugins put a module in the page, so the page loads without them',
      action: 'unplugin',
      port,
      cause,
    })
    return undefined
  }
}

module.exports = async function preambleLoader(this: LoaderContext<unknown>, source: string): Promise<void> {
  const callback = this.async()
  const body = await readPreambleModule(this.resourceQuery)
  if (!this.resourceQuery || body === undefined) this.cacheable(false)
  callback(null, body ?? source)
}
