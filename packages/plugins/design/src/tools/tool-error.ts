import type {EvlogError} from 'evlog'
import * as Tool from '@conciv/protocol/schema/tool'

export function toToolError(error: EvlogError): Tool.Error {
  return Tool.toolError({
    message: error.fix === undefined ? error.message : `${error.message}. ${error.fix}`,
    error: error.cause,
    metadata: {code: error.code ?? 'DESIGN_FAILED'},
  })
}
