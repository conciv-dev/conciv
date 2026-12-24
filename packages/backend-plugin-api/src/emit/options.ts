import path from 'node:path'
import type {Emission} from './artifacts.js'

export interface ExperimentalOptions {
  readonly entry?: string
  readonly outFile?: string
}

const DEFAULT_ENTRY = 'src/plugin-experimental.tsx'

const DEFAULT_OUT_FILE = 'dist/plugin-experimental.cjs'

export function resolvedEmission(options: ExperimentalOptions): Emission {
  return {
    entry: path.resolve(process.cwd(), options.entry ?? DEFAULT_ENTRY),
    outFile: path.resolve(process.cwd(), options.outFile ?? DEFAULT_OUT_FILE),
  }
}
