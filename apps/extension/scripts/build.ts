import {copyFile, readFile, rm, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build, type Plugin} from 'vite'

type Entry = {entry: string; file: string; format: 'es' | 'iife'; name: string}

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'dist')

const SIDE_PANEL_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>conciv</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body>
    <script type="module" src="sidepanel.js"></script>
  </body>
</html>
`

const FORBIDDEN_CODE = /eval\(|new Function/
const ZOD_UTIL = /[\\/]zod[\\/]v4[\\/]core[\\/]util\.js$/

const ENTRIES: Entry[] = [
  {entry: 'src/service-worker.ts', file: 'service-worker.js', format: 'es', name: 'ServiceWorker'},
  {entry: 'src/content/content.ts', file: 'content.js', format: 'iife', name: 'ConcivContent'},
  {entry: 'src/sidepanel.ts', file: 'sidepanel.js', format: 'es', name: 'ConcivSidePanel'},
]

function readVersion(text: string): string {
  const {version}: {version?: unknown} = JSON.parse(text)
  if (typeof version !== 'string') throw new Error('package.json has no version')
  return version
}

function withoutCodeGeneration(): Plugin {
  return {
    name: 'conciv:no-code-generation',
    transform(code, id) {
      if (!ZOD_UTIL.test(id)) return null
      return code.replace('new F("");', "throw new Error('code generation is not available');")
    },
  }
}

async function assertNoCodeGeneration(): Promise<void> {
  for (const entry of ENTRIES) {
    if (FORBIDDEN_CODE.test(await readFile(join(dist, entry.file), 'utf8'))) {
      throw new Error(`${entry.file} contains eval or new Function, which the store build forbids`)
    }
  }
}

async function bundle(entry: Entry): Promise<void> {
  await build({
    configFile: false,
    root,
    logLevel: 'warn',
    plugins: [withoutCodeGeneration()],
    build: {
      outDir: dist,
      emptyOutDir: false,
      minify: false,
      sourcemap: false,
      target: 'chrome120',
      lib: {entry: join(root, entry.entry), formats: [entry.format], name: entry.name, fileName: () => entry.file},
    },
  })
}

async function writeManifest(): Promise<void> {
  const version = readVersion(await readFile(join(root, 'package.json'), 'utf8'))
  const base: object = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'))
  await writeFile(join(dist, 'manifest.json'), `${JSON.stringify({...base, version}, null, 2)}\n`)
}

await rm(dist, {recursive: true, force: true})
for (const entry of ENTRIES) await bundle(entry)
await writeFile(join(dist, 'sidepanel.html'), SIDE_PANEL_HTML)
await copyFile(
  fileURLToPath(import.meta.resolve('@internal/overlay-runtime/global')),
  join(dist, 'overlay-runtime.global.js'),
)
await writeManifest()
await assertNoCodeGeneration()
