import * as Tool from '@conciv/protocol/schema/tool'
import {Context, Effect} from 'effect'
import {z} from 'zod'
import {ProjectComponents} from '../services/components.js'
import {ComponentCatalogSchema} from '../model/component.js'
import {parsedAnswer, toolFailure} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'

const MAX_COMPONENTS = 200

const LISTED_BY_DEFAULT = 60

const ComponentsInputSchema = z.object({
  show: z.string().min(1).nullish(),
  prefer: z.string().min(1).nullish(),
  doNotUse: z.string().min(1).nullish(),
  clear: z.string().min(1).nullish(),
  limit: z.number().int().positive().max(MAX_COMPONENTS).nullish(),
})

const DESCRIPTION =
  'Lists the components this project already has, read from the modules the dev server builds, so a page is built from them instead of from new ones. The kit comes first (tier kit, a component imported from a package, with its version), then the project own components (tier app, every import the bundler resolves inside the project, through a path or an alias alike), then any component whose import could not be resolved at all, which carries a null tier and names the specifier in unresolved; rest counts the components past the limit. role tells a page from a part when the routes are known: a component a route renders at the top of the page is a page, nobody builds from it, so those tiers order the parts and every page is listed after all of them; with no route known role is null for every component and the catalog makes no such split rather than guessing at one. Each carries its name, the file and export it comes from, the import line to write, the props its call sites pass with how often, and how often it is imported and rendered. The import line of a kit component names its package, and the import line of a project component names its file from the project root, so make that path relative to the file being written. Inside each tier the order is how central the component is to what this project is built from, which is a PageRank over the component graph: with no route known it is seeded uniformly, so a component important components use outranks one nobody uses, and when the routes are known it is personalized toward them, so a component a page is built from outranks one a page imports out of habit and a component no page reaches falls to nothing. rank carries that score with the reason for it: usedBy is how many components render or import it, routes is how many routes reach it or null when the routes were never known, and renders beside it is how often it is rendered. seeds says which of the two produced the order: mode is uniform or personalized, source names where the routes came from, declared by the framework plugin that owns the router or observed at the root of a page conciv measured, routes lists the ones it was seeded from, and unseeded states why there were none, so nothing reaches this component reads apart from the routes were never known. ranking answers with the resolved ranking configuration the order used, read from the plugin options at startup and the same for every call. show gives one component by name with every prop; prefer, doNotUse and clear mark a component by name and the mark lasts between sessions and ranks the lists. Every component this catalog lists carries standing in-use, which is a component the project’s own modules declare, import or render. show also answers a component no module of this project writes yet: where the catalog holds no such name, the packages package.json states as dependencies are read for one that exports it, and that entry answers in available with standing available, its name, the package and version it is exported from, the exported name and the import line to write, and with no rank, renders, imports or props at all, because a component nothing has imported has no count of any of them and a zero there would read as a component nobody uses. Such an entry is never listed and never ranked beside the project’s own, so available is empty on a listing and a name this catalog does not list may still be one the project can import: ask for it by name with show. A project with no components answers with an empty catalog. unresolved lists every import specifier the walk could not read as a package or as a path, each with the file it was imported from and the reason, so a component with a null tier can be explained. Call this before writing a new component. Use obtain only when a needed component is missing. When obtain.state is established, use only the workflow documented in shared for any design system addition. With local, keep the component in the page file. With unknown, no source could be established.'

const asked = (value: string | null | undefined): string | null => value ?? null

export const designComponentsTool = (input: {
  readonly services: Context.Context<ProjectComponents>
}): Tool.Info<typeof ComponentsInputSchema, typeof ComponentCatalogSchema> => ({
  name: 'components',
  description: DESCRIPTION,
  options: DESIGN_TOOL_OPTIONS,
  input: ComponentsInputSchema,
  output: ComponentCatalogSchema,
  execute: (args) =>
    Effect.gen(function* () {
      const components = yield* ProjectComponents
      const prefer = asked(args.prefer)
      const doNotUse = asked(args.doNotUse)
      const clear = asked(args.clear)
      if (prefer !== null) yield* components.mark({name: prefer, mark: 'prefer'})
      if (doNotUse !== null) yield* components.mark({name: doNotUse, mark: 'do-not-use'})
      if (clear !== null) yield* components.mark({name: clear, mark: null})
      const show = asked(args.show)
      const catalog =
        show === null
          ? yield* components.listed({limit: args.limit ?? LISTED_BY_DEFAULT})
          : yield* components.shown(show)
      return {
        output: yield* parsedAnswer({
          schema: ComponentCatalogSchema,
          answer: {...catalog, obtain: yield* components.obtain},
          tool: 'design_components',
          wrote: null,
        }),
      }
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure), Effect.withSpan('design.components')),
})
