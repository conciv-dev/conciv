import {extname} from 'node:path'
import type {Engine} from '@conciv/backend'
import {modulePath} from '@conciv/types/module-id'

const SCRIPT_EXTENSIONS = ['', '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts']

export function isScriptModule(id: string): boolean {
  return SCRIPT_EXTENSIONS.includes(extname(modulePath(id)))
}

export function makePluginBundlerHooks(engine: () => Engine | undefined | Promise<Engine | undefined>) {
  return {
    async transform(code: string, id: string) {
      return (await (await engine())?.bundler.transform(code, id)) ?? null
    },
    async resolveId(id: string, importer: string | undefined) {
      return (await (await engine())?.bundler.resolveId(id, importer)) ?? null
    },
    async load(id: string) {
      return (await (await engine())?.bundler.load(id)) ?? null
    },
  }
}
