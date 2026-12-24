import {defineBundlerBridge, type BundlerBridge} from '@conciv/protocol/schema/bundler'

export function devServerBridge(urls: {local: string[]; network: string[]}): BundlerBridge {
  return defineBundlerBridge({
    id: 'kit',
    config: () => ({root: '/project', base: '/', mode: 'development', aliases: [], plugins: []}),
    resolve: async () => ({id: null}),
    moduleGraph: () => [],
    transform: async () => ({code: null}),
    urls: () => urls,
    restart: async () => {},
  })
}
