import {relative} from 'node:path'
import {fileURLToPath} from 'node:url'
import {brandAssetsAlias} from '@internal/brand/vite-alias'
import solid from 'vite-plugin-solid'
import {defineConfig} from 'vitest/config'
import {isE2eApp, workspacePackages} from './shards.ts'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))

const REACT_COMPILER = '@vitejs/plugin-react'

const PACKAGES = workspacePackages(ROOT).filter((entry) => !isE2eApp(entry))

export default defineConfig({
  root: ROOT,
  plugins: [
    solid({
      exclude: PACKAGES.filter((entry) => entry.dependencies.includes(REACT_COMPILER)).map(({dir}) => `${dir}/**`),
    }),
  ],
  resolve: {alias: [brandAssetsAlias]},
  test: {
    environment: 'node',
    include: [],
    passWithNoTests: true,
    coverage: {
      enabled: true,
      provider: 'v8',
      reporter: ['lcovonly'],
      reportsDirectory: 'untested-sources',
      include: PACKAGES.map(({dir}) => `${relative(ROOT, dir)}/src/**/*.{ts,tsx,js}`),
      exclude: ['**/*.test.*', '**/*.stories.*'],
    },
  },
})
