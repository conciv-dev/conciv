import {access} from 'node:fs/promises'
import {join} from 'node:path'
import {VARIANT_PROMPT_FILE} from '@internal/plugin-napl/workspace'

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

export function isVariantWorkspace(directory: string): Promise<boolean> {
  return access(join(directory, VARIANT_PROMPT_FILE)).then(
    () => true,
    (error: unknown) => {
      if (isMissing(error)) return false
      throw error
    },
  )
}
