import type {NextConfig} from 'next'
import {pathToFileURL} from 'node:url'
import {withConciv} from '@conciv/it/plugin/nextjs'
import {e2ePluginCopyDir} from '@internal/e2e-utils/dev-endpoint'

const distDir = process.env.CONCIV_E2E_DIST_DIR
const stateRoot = process.env.CONCIV_E2E_STATE_ROOT
const tsconfigPath = process.env.CONCIV_E2E_TSCONFIG

const nextConfig: NextConfig = {
  experimental: {agentUpgrade: false},
  ...(distDir === undefined ? {} : {distDir}),
  ...(tsconfigPath === undefined ? {} : {typescript: {tsconfigPath}}),
}

export default withConciv(nextConfig, {
  ...(stateRoot === undefined ? {} : {stateRoot}),
  plugins: [
    './node_modules/@conciv/plugin-viewport',
    pathToFileURL(e2ePluginCopyDir(import.meta.dirname, 'live-line')).href,
    pathToFileURL(e2ePluginCopyDir(import.meta.dirname, 'hook-boom')).href,
  ],
})
