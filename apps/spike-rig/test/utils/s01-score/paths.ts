import {fileURLToPath} from 'node:url'

export const MAIN = fileURLToPath(new URL('../../../src/s01/score/main.ts', import.meta.url))
export const REBASE_CHECK = fileURLToPath(new URL('../../../scripts/rebase-check.ts', import.meta.url))
