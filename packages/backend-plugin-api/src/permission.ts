import * as Agent from '@conciv/protocol/schema/agent'
import * as Permission from '@conciv/protocol/schema/permission'
import {Schema} from 'effect'

export const AssertInput = Schema.Struct({
  sessionId: Permission.Request.fields.sessionId,
  agent: Agent.Id.pipe(Schema.optional),
  source: Permission.Request.fields.source,
  ...Permission.Ask.fields,
})
export interface AssertInput extends Schema.Schema.Type<typeof AssertInput> {}
