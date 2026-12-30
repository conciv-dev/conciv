const {z} = require('zod')
const {log} = require('evlog')

const Port = z.coerce.number().int().min(1).max(65535)
const Install = z.object({
  plugin: z.string().regex(/\S/u),
  source: z.string().regex(/\S/u).nullable().catch(null),
})
const Installs = z.array(Install.nullable().catch(null))

function partitionInstalls(installs) {
  const sources = []
  const skipped = []
  for (const install of installs) {
    if (install === null) skipped.push(null)
    else if (install.source === null) skipped.push(install.plugin)
    else sources.push(install.source)
  }
  return {sources, skipped}
}

async function readInstalls() {
  let port
  try {
    port = Port.parse(process.env.NEXT_PUBLIC_CONCIV_PORT)
    const response = await fetch(`http://127.0.0.1:${port}/installs`, {
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const {sources, skipped} = partitionInstalls(Installs.parse(await response.json()))
    if (skipped.length > 0) {
      log.warn({
        message: 'the page skipped plugin installs with invalid entries or missing sources',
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

module.exports = async function installLoader(source) {
  const callback = this.async()
  const sources = await readInstalls()
  callback(null, [...sources.map((code) => `{\n${code}\n}`), source].join('\n'))
}
