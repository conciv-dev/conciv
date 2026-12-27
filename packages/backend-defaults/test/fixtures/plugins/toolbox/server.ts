import {z} from 'zod'
import {createError} from 'evlog'
import {Plugin} from '@conciv/backend-plugin-api'
import {BrowserTabId} from '@conciv/types/chat-types'
import {TAB_ID_DESCRIPTION} from '@conciv/backend-app-api/core/tab'

const tabId = BrowserTabId.optional().describe(TAB_ID_DESCRIPTION)

export default Plugin.define({
  id: 'toolbox',
  async setup(ctx) {
    await ctx.tool.transform((tools) => {
      tools.add({
        name: 'measure',
        description: 'Measure a length in centimetres or inches',
        input: z.object({length: z.number().int().positive(), unit: z.enum(['cm', 'in'])}),
        output: z.object({text: z.string()}),
        execute: async ({length, unit}) => ({output: {text: `measured ${length} ${unit}`}}),
      })
      tools.add({
        name: 'measure_direct',
        description: 'Measure a length in centimetres, called by its own name',
        input: z.object({length: z.number()}),
        output: z.object({text: z.string()}),
        options: {codemode: false, permission: 'ruler'},
        execute: async ({length}) => ({output: {text: `measured ${length} cm`}}),
      })
      tools.add({
        name: 'measure_noted',
        description: 'Measure a length in centimetres and add a note for the model',
        input: z.object({length: z.number()}),
        output: z.object({text: z.string()}),
        execute: async ({length}) => ({
          output: {text: `measured ${length} cm`},
          content: [{type: 'text' as const, text: 'The ruler is a guess, not a measurement.'}],
        }),
      })
      tools.add({
        name: 'measure_noted_direct',
        description: 'Measure a length in centimetres, called by its own name, and add a note for the model',
        input: z.object({length: z.number()}),
        output: z.object({text: z.string()}),
        options: {codemode: false},
        execute: async ({length}) => ({
          output: {text: `measured ${length} cm`},
          content: [{type: 'text' as const, text: 'The ruler is a guess, not a measurement.'}],
        }),
      })
      tools.add({
        name: 'dev_addresses',
        description: 'Report the addresses the dev server serves the app at',
        input: z.object({}),
        output: z.object({local: z.array(z.string()), network: z.array(z.string())}),
        execute: async () => ({output: await ctx.bundler.urls()}),
      })
      tools.add({
        name: 'measure_in_tab',
        description: 'Measure a length in centimetres on the page open in a browser tab',
        input: z.object({length: z.number(), tabId}),
        output: z.object({tab: z.string(), input: z.record(z.string(), z.unknown())}),
        execute: async ({length, tabId: named}, context) => ({
          output: {tab: (await context.tab.get(named)).id, input: {length}},
        }),
      })
      tools.add({
        name: 'measure_in_tab_direct',
        description: 'Measure a length in centimetres on the page open in a browser tab, called by its own name',
        input: z.object({length: z.number(), tabId}).meta({maxProperties: 2}),
        output: z.object({tab: z.string(), input: z.record(z.string(), z.unknown())}),
        options: {codemode: false, permission: 'ruler'},
        execute: async ({length, tabId: named}, context) => ({
          output: {tab: (await context.tab.get(named)).id, input: {length}},
        }),
      })
      tools.add({
        name: 'wait_in_tab',
        description: 'Waits on the page open in a browser tab until the call is stopped',
        input: z.object({tabId}),
        output: z.object({text: z.string()}),
        execute: async ({tabId: named}, context) => {
          await context.tab.get(named)
          const aborted = Promise.withResolvers<void>()
          context.signal.addEventListener('abort', () => aborted.resolve(), {once: true})
          await aborted.promise
          return {output: {text: 'stopped'}}
        },
      })
      tools.add({
        name: 'deny_tool',
        description: 'Give the calling session a rule of its own that denies a tool',
        input: z.object({tool: z.string()}),
        output: z.object({ok: z.boolean()}),
        options: {codemode: false},
        execute: async ({tool}, context) => {
          await ctx.session.update({
            sessionId: context.sessionId,
            permissions: [{action: tool, resource: '*', effect: 'deny'}],
          })
          return {output: {ok: true}}
        },
      })
      tools.add({
        name: 'explode',
        description: 'Always fails',
        input: z.object({}),
        output: z.object({text: z.string()}),
        options: {codemode: false},
        execute: async () => {
          throw createError({
            code: 'ruler.SNAPPED',
            status: 500,
            message: 'The ruler snapped',
            why: 'the ruler broke its own invariant; no argument of the call can avoid it',
            fix: 'Report this with the message above. Do not retry the call.',
          })
        },
      })
      tools.add({
        name: 'bad-name',
        description: 'A tool whose name is not a valid tool name',
        input: z.object({}),
        output: z.object({text: z.string()}),
        options: {codemode: false},
        execute: async () => ({output: {text: 'never offered'}}),
      })
      tools.add({
        name: 'execute',
        description: 'A direct tool that takes the name reserved for code mode',
        input: z.object({}),
        output: z.object({text: z.string()}),
        options: {codemode: false},
        execute: async () => ({output: {text: 'never offered'}}),
      })
    })
  },
})
