import {z} from 'zod'
import {log} from 'evlog'
import type {LoaderContext} from 'webpack'

const Port = z.coerce.number().int().min(1).max(65535)
const Preamble = z.object({
  plugin: z.string().regex(/\S/u),
  source: z.string().regex(/\S/u).nullable().catch(null),
})
const Preambles = z.array(Preamble.nullable().catch(null))

function partitionPreambles(preambles: z.infer<typeof Preambles>) {
  const sources: string[] = []
  const skipped: (string | null)[] = []
  for (const preamble of preambles) {
    if (preamble === null) skipped.push(null)
    else if (preamble.source === null) skipped.push(preamble.plugin)
    else sources.push(preamble.source)
  }
  return {sources, skipped}
}

async function readPreambles(): Promise<string[]> {
  let port: number | undefined
  try {
    port = Port.parse(process.env.NEXT_PUBLIC_CONCIV_PORT)
    const response = await fetch(`http://127.0.0.1:${port}/preambles`, {
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const {sources, skipped} = partitionPreambles(Preambles.parse(await response.json()))
    if (skipped.length > 0) {
      log.warn({
        message: 'the page skipped plugin preambles with invalid entries or missing sources',
        action: 'unplugin',
        port,
        plugins: skipped,
        count: skipped.length,
      })
    }
    return sources
  } catch (cause) {
    log.warn({
      message: 'the engine could not say which plugins put a module in the page, so the page loads without them',
      action: 'unplugin',
      port,
      cause,
    })
    return []
  }
}

module.exports = async function preambleLoader(this: LoaderContext<unknown>, source: string): Promise<void> {
  const callback = this.async()
  const sources = await readPreambles()
  callback(null, [...sources.map((code) => `{\n${code}\n}`), source].join('\n'))
}
