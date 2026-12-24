export const publishedOutDir = 'dist'

export const engineArtefacts = {
  server: 'index.js',
  rpc: 'rpc.js',
  bundle: 'plugin-experimental.cjs',
} as const

export const pageHalfArtefacts = {
  pageHalf: 'page-half.js',
  pageHalfShared: 'page-half-shared.js',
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

export function bundlerSpecifier(artefact: BundlerArtefact): string {
  return `./${bundlerArtefacts[artefact]}`
}

export function publishedPageHalfPaths(): readonly string[] {
  return Object.values(pageHalfArtefacts).map((name) => `${publishedOutDir}/${name}`)
}
