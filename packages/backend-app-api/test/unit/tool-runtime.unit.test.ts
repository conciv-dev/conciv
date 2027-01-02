import {Effect, JsonSchema} from 'effect'
import {describe, expect, it} from 'vitest'
import {evlogLoggerLayer} from '@internal/log/effect'
import type * as ToolSchema from '@conciv/protocol/schema/tool'
import {Agent, SessionSchema, Tool, ToolRuntime} from '../../src/index.js'

describe('a tool whose declared input the engine cannot read', () => {
  it('runs with the arguments as they arrived and warns once, naming the tool, where a readable schema refuses the same arguments and says nothing', async () => {
    type Line = {level: string; fields: Readonly<Record<string, unknown>>}

    const unreadable: JsonSchema.JsonSchema = {$ref: '#/$defs/missing'}
    const readable: JsonSchema.JsonSchema = {
      type: 'object',
      properties: {city: {type: 'string'}},
      required: ['city'],
    }

    const echo = (input: JsonSchema.JsonSchema): ToolSchema.Info<JsonSchema.JsonSchema, undefined> => ({
      name: 'wind_speed',
      description: 'Answer with the arguments it was given',
      input,
      execute: (received: unknown) => Effect.succeed({content: JSON.stringify(received)}),
    })

    const context = (): Tool.Context => ({
      sessionId: SessionSchema.Id.make('ses_tool_runtime'),
      agent: Agent.defaultId,
      messageId: undefined,
      id: Tool.CallId.make('call_tool_runtime'),
      origin: 'chat',
      client: null,
      clientSession: null,
      browserTabId: null,
      progress: () => Effect.void,
      permission: {assert: () => Effect.void},
      tab: {get: () => Effect.fail(Tool.makeError({message: 'this call acts in no page'}))},
    })

    const call = (schema: JsonSchema.JsonSchema, input: unknown, lines: Line[]) =>
      Effect.runPromise(
        Effect.result(ToolRuntime.execute(echo(schema), input, context())).pipe(
          Effect.provide(
            evlogLoggerLayer({}, (level: string, fields: Readonly<Record<string, unknown>>) => {
              lines.push({level, fields})
            }),
          ),
        ),
      )

    const warned: Line[] = []
    const unvalidated = await call(unreadable, {city: 42}, warned)

    expect(unvalidated).toMatchObject({
      _tag: 'Success',
      success: {content: [{type: 'text', text: '{"city":42}'}]},
    })
    expect(warned).toEqual([
      {
        level: 'warn',
        fields: {
          message: 'a tool declares an input schema the engine cannot read, so its arguments ran unvalidated',
          tool: 'wind_speed',
        },
      },
    ])

    const quiet: Line[] = []
    const refused = await call(readable, {city: 42}, quiet)

    expect(refused).toMatchObject({
      _tag: 'Failure',
      failure: {message: expect.stringContaining('Invalid arguments for tool "wind_speed":')},
    })
    expect(quiet).toEqual([])
  })
})
