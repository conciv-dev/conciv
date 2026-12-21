import * as Tool from '@conciv/protocol/schema/tool'
import {Context, Effect} from 'effect'
import {z} from 'zod'
import {ProjectComponents} from '../services/components.js'
import {ComponentCatalogSchema} from '../model/component.js'
import {toolFailure} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'

const MAX_COMPONENTS = 200

const LISTED_BY_DEFAULT = 60

export const ComponentsInputSchema = z.object({
  show: z.string().min(1).nullish(),
  prefer: z.string().min(1).nullish(),
  doNotUse: z.string().min(1).nullish(),
  clear: z.string().min(1).nullish(),
  limit: z.number().int().positive().max(MAX_COMPONENTS).nullish(),
})

export type ComponentsInput = z.infer<typeof ComponentsInputSchema>

export const ComponentsOutputSchema = ComponentCatalogSchema

export type ComponentsOutput = z.infer<typeof ComponentsOutputSchema>

const DESCRIPTION =
  'Lists the components this project already has, read from the modules the dev server builds, so a page is built from them instead of from new ones. The kit comes first (tier kit, a component imported from a package, with its version), then the project own components (tier app, every import the bundler resolves inside the project, through a path or an alias alike), then any component whose import could not be resolved at all, which carries a null tier and names the specifier in unresolved; rest counts the components past the limit. role tells a page from a part: a component a route module declares is a page, nobody builds from it, so those tiers order the parts and every page is listed after all of them, while a route still seeds the ranking. Each carries its name, the file and export it comes from, the import line to write, the props its call sites pass with how often, and how often it is imported and rendered. The import line of a kit component names its package, and the import line of a project component names its file from the project root, so make that path relative to the file being written. Inside each tier the order is how central the component is to what this project is built from, which is a personalized PageRank over the component graph seeded from the route modules, so a component important components use outranks one a route imports out of habit, and a component no route reaches falls to nothing. rank carries that score with the reason for it: usedBy is how many components render or import it, routes is how many routes reach it, and renders beside it is how often it is rendered. ranking answers with the resolved ranking configuration the order used, read from the plugin options at startup and the same for every call. show gives one component by name with every prop; prefer, doNotUse and clear mark a component by name and the mark lasts between sessions and ranks the lists. A project with no components answers with an empty catalog. unresolved lists every import specifier the walk could not read as a package or as a path, each with the file it was imported from and the reason, so a component with a null tier can be explained. Call this before writing a new component.'

const asked = (value: string | null | undefined): string | null => value ?? null

export const designComponentsTool = (input: {
  readonly services: Context.Context<ProjectComponents>
}): Tool.Info<typeof ComponentsInputSchema, typeof ComponentsOutputSchema> => ({
  name: 'components',
  description: DESCRIPTION,
  options: DESIGN_TOOL_OPTIONS,
  input: ComponentsInputSchema,
  output: ComponentsOutputSchema,
  execute: (args) =>
    Effect.gen(function* () {
      const components = yield* ProjectComponents
      const prefer = asked(args.prefer)
      const doNotUse = asked(args.doNotUse)
      const clear = asked(args.clear)
      const show = asked(args.show)
      if (prefer !== null) yield* components.mark({name: prefer, mark: 'prefer'})
      if (doNotUse !== null) yield* components.mark({name: doNotUse, mark: 'do-not-use'})
      if (clear !== null) yield* components.mark({name: clear, mark: null})
      const catalog =
        show === null
          ? yield* components.listed({limit: args.limit ?? LISTED_BY_DEFAULT})
          : yield* components.shown(show)
      return {output: ComponentsOutputSchema.parse(catalog)}
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure), Effect.withSpan('design.components')),
})
