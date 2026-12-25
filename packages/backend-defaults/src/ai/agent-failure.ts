import {agentErrors, toolErrors} from '@conciv/errors'

export function isAgentFailure(error: unknown) {
  return agentErrors.MALFORMED.is(error) || toolErrors.WIDGET_LEFT.is(error)
}
