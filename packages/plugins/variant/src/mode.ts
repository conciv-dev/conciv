import {access} from 'node:fs/promises'
import {join} from 'node:path'
import {VARIANT_PROMPT_FILE} from '@internal/plugin-napl/workspace'

export function isVariantWorkspace(directory: string): Promise<boolean> {
  return access(join(directory, VARIANT_PROMPT_FILE)).then(
    () => true,
    () => false,
  )
}
