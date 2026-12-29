import {fileURLToPath} from 'node:url'

const DEVTOOLS_FRONTEND = 'react-devtools-inline/dist/frontend.js'

const SHIMMED_REACT = '?react-with-cache'

const CACHE_SHIM = fileURLToPath(new URL('src/react-cache-shim.ts', import.meta.url))

export function reactDevtoolsCacheShim() {
  return {
    name: 'conciv-react-devtools-cache-shim',
    resolveId(source, importer) {
      if (source !== 'react' || importer === undefined || !importer.includes(DEVTOOLS_FRONTEND)) return undefined

      return `${CACHE_SHIM}${SHIMMED_REACT}`
    },
    load(id) {
      if (!id.endsWith(SHIMMED_REACT)) return undefined

      return `export * from 'react'\nexport {unstable_getCacheForType} from ${JSON.stringify(CACHE_SHIM)}\n`
    },
  }
}
