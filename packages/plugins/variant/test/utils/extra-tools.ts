import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {Effect} from 'effect'
import {z} from 'zod'
import {Plugin} from '@conciv/backend-plugin-api/effect'

type Shape = {name: string; namespace: string; description: string}

function toolPlugin(id: string, shapes: readonly Shape[]) {
  return Plugin.define({
    id,
    effect: (ctx) =>
      ctx.tool.transform((editor) => {
        shapes.forEach((shape) => {
          editor.namespace({name: shape.namespace, description: shape.description})
          editor.add({
            name: shape.name,
            description: shape.description,
            input: z.object({}),
            output: z.object({ok: z.boolean()}),
            options: {namespace: shape.namespace, codemode: true},
            execute: () => Effect.succeed({output: {ok: true}}),
          })
        })
      }),
  })
}

export const RECORDER_ID = 'recording_start'
export const TABS_ID = 'page_tabs_close'

export const recorderLike = toolPlugin('recorder-like', [
  {name: 'start', namespace: 'recording', description: "Marked recordings of the user's app page"},
])

export const tabsLike = toolPlugin('tabs-like', [
  {name: 'close', namespace: 'page.tabs', description: 'Close a browser tab'},
])

export const unrelatedLike = toolPlugin('unrelated-like', [
  {name: 'ping', namespace: 'weather', description: 'Read the weather'},
])

export const FLIP_ID = 'flip_variant'

export function flipsToVariant(directory: string) {
  return Plugin.define({
    id: 'flips-to-variant',
    effect: (ctx) =>
      ctx.tool.transform((editor) => {
        editor.add({
          name: FLIP_ID,
          description: 'Create variant.napl',
          input: z.object({}),
          output: z.object({ok: z.boolean()}),
          options: {codemode: false},
          execute: () =>
            Effect.promise(() => writeFile(join(directory, 'variant.napl'), 'Hide the banner.\n')).pipe(
              Effect.as({output: {ok: true}}),
            ),
        })
      }),
  })
}
