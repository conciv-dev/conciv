import * as Tool from '@conciv/protocol/schema/tool'
import {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'

export const toolFailure = (error: DesignError) =>
  Effect.fail(Tool.toolError({message: error.message, error, metadata: {code: error.code, fix: error.fix}}))
