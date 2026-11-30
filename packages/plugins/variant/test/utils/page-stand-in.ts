import {Effect, Schema} from 'effect'
import {z} from 'zod'
import {Skill} from '@conciv/backend-plugin-api'
import {Plugin} from '@conciv/backend-plugin-api/effect'

const OPERATIONS = ['route', 'click', 'screenshot', 'query', 'changes', 'tabs.list'] as const

export const PAGE_TOOL_IDS = [
  'page_route',
  'page_click',
  'page_screenshot',
  'page_query',
  'page_changes',
  'page_tabs_list',
]

export const PAGE_SKILL_ID = 'page'

const SKILL = Schema.decodeUnknownSync(Skill.Info)({
  id: PAGE_SKILL_ID,
  name: 'Page',
  description: "Drive the user's live page. Load it before your first page tool call.",
  path: 'skill://page/SKILL.md',
  content: '# The live page\n\nCall the page tools from code mode as external_page_*.',
})

export const pageStandIn = Plugin.define({
  id: 'conciv.page',
  effect: (ctx) =>
    Effect.gen(function* () {
      yield* ctx.skill.transform((editor) => editor.add(SKILL))
      yield* ctx.tool.transform((editor) => {
        editor.namespace({name: 'page', description: 'Live page tools.'})
        editor.namespace({name: 'page.tabs', description: 'Browser tabs.'})
        OPERATIONS.forEach((operation) => {
          const separator = operation.lastIndexOf('.')
          editor.add({
            name: operation.slice(separator + 1),
            description: `page ${operation}`,
            input: z.object({}),
            output: z.object({ok: z.boolean()}),
            options: {
              namespace: separator < 0 ? 'page' : `page.${operation.slice(0, separator)}`,
              permission: 'page',
              codemode: true,
              pinned: operation === 'click',
            },
            execute: () => Effect.succeed({output: {ok: true}}),
          })
        })
      })
    }),
})
