export const widgetPackage = '@conciv/app'

export const publishedOutDir = 'dist'

export const sourcePluginDirs = ['plugin', 'plugins'] as const

export const engineArtefacts = {
  server: 'index.js',
  rpc: 'rpc.js',
  bundle: 'plugin-experimental.cjs',
} as const

export const pageHalfArtefacts = {
  pageHalf: 'page-half.js',
  pageHalfInline: 'page-half.inline.js',
} as const

export const bundlerArtefacts = {
  ...pageHalfArtefacts,
  bundlerHalf: 'bundler-hooks.js',
} as const

export type EngineArtefact = keyof typeof engineArtefacts

export type BundlerArtefact = keyof typeof bundlerArtefacts

export function publishedEnginePath(artefact: EngineArtefact): string {
  return `${publishedOutDir}/${engineArtefacts[artefact]}`
}

export function publishedBundlerPath(artefact: BundlerArtefact): string {
  return `${publishedOutDir}/${bundlerArtefacts[artefact]}`
}
