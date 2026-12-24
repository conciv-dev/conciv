import type * as Bundler from '@conciv/protocol/schema/bundler'

export function devServerAddress(bundler: Bundler.BundlerBridge | undefined): string | null {
  if (bundler === undefined) return null
  const {local, network} = bundler.urls()
  return local[0] ?? network[0] ?? null
}
