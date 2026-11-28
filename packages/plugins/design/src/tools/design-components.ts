import {Effect, Schema} from 'effect'
import type * as Tool from '@conciv/protocol/schema/tool'
import {CatalogMachine} from '../catalog/catalog-machine.js'
import type {CatalogShape} from '../catalog/catalog.js'
import {Component, NodeRef, Ranked} from '../model/catalog.js'
import type {Options} from '../options.js'
import type {CheckStoreShape} from '../store/check-store.js'
import {toToolError} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'

const Named = Schema.optional(Schema.String.check(Schema.isMinLength(1)))

const ComponentsInput = Schema.Struct({
  frames: Schema.optional(Schema.String).annotate({
    description: 'the frame set design_check measured, for what the page renders now; the last checked set when absent',
  }),
  show: Named.annotate({description: 'the component name to show in full'}),
  prefer: Named.annotate({description: 'a component name to rank first'}),
  doNotUse: Named.annotate({description: 'a component name to leave out of the list'}),
  clear: Named.annotate({description: 'a component name to unmark'}),
})

const ComponentsOutput = Schema.Struct({
  text: Schema.String,
  components: Schema.optional(Schema.Array(Ranked)),
  component: Schema.optional(Schema.Struct({...Component.fields, nodes: Schema.Array(NodeRef)})),
})

const NO_WALK =
  'the component walk is not available in this version: the catalog lists no components until it is (the rest of the design tools work)'

export function designComponentsTool(input: {
  readonly catalog: CatalogShape
  readonly store: CheckStoreShape
  readonly options: Options['catalog']
}) {
  const {catalog, store, options} = input
  const tool: Tool.Info<typeof ComponentsInput, typeof ComponentsOutput> = {
    name: 'components',
    options: DESIGN_TOOL_OPTIONS,
    description:
      'Lists the components of this project to build the page from, ranked: the kit first in full, then the app own components, then a count of the rest; each with its import line, file, sentence, the props that matter, a usage and how often it is imported and rendered on the page. show gives one component with every prop and the design nodes it rendered; prefer, doNotUse and clear mark a component by name. Build from these before writing a new component.',
    input: ComponentsInput,
    output: ComponentsOutput,
    execute: (args, context) =>
      Effect.gen(function* () {
        const marks = CatalogMachine.requestedMarks(args)
        yield* Effect.forEach(marks, (entry) => catalog.mark(entry.name, entry.mark), {discard: true})
        if (args.show !== undefined) {
          const shown = yield* catalog.show(args.show)
          return {
            output: {
              text: CatalogMachine.shownText(shown.component, shown.nodes),
              component: {...shown.component, nodes: shown.nodes},
            },
          }
        }
        const records = yield* store.read('node_components', context.sessionId)
        const live = CatalogMachine.liveSources(records, args.frames ?? null)
        const components = yield* catalog.list({live, hidden: false})
        const listed = CatalogMachine.renderComponents({
          ranked: components,
          appTierFull: options.appTierFull,
          hints: [],
        })
        return {output: {text: catalog.walking ? listed : `${NO_WALK}\n\n${listed}`, components}}
      }).pipe(Effect.mapError(toToolError)),
  }
  return tool
}
