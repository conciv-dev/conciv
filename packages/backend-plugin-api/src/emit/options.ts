import path from 'node:path'
import {publishedEnginePath} from '@conciv/types/plugin-layout'
import type {Emission} from './artefacts.js'

export interface ExperimentalOptions {
  readonly entry?: string
  readonly outFile?: string
}

const DEFAULT_ENTRY = 'src/plugin-experimental.tsx'

const DEFAULT_OUT_FILE = publishedEnginePath('bundle')

export function resolvedEmission(options: ExperimentalOptions): Emission {
  return {
    entry: path.resolve(process.cwd(), options.entry ?? DEFAULT_ENTRY),
    outFile: path.resolve(process.cwd(), options.outFile ?? DEFAULT_OUT_FILE),
  }
}
