import path from 'node:path'
import {createUnplugin, type UnpluginInstance} from 'unplugin'
import {modulePath} from '@conciv/types/module-id'
import {declaresBundlerHook} from './split/analyse.js'
import {engineWithoutHooks} from './split/compile.js'
import {langOfFile} from './split/lang.js'
import {emitArtefacts, emitHalves} from './emit/artefacts.js'
import {diskDefinition, MARKER, twoDefinitions, type Engine} from './emit/definition.js'
import {resolvedEmission, type ExperimentalOptions} from './emit/options.js'

export type {ExperimentalOptions} from './emit/options.js'
export {experimentalExports} from './emit/exports.js'

/**
 * Builds a conciv plugin, as one plugin for whichever bundler the author already builds with. Added to that build and
 * given nothing else, it lifts the `hooks` declaration out of the engine entry, so the engine bundle carries neither
 * the declaration nor the browser code only it reached, and emits everything the declaration and the browser entry
 * imply: the `./plugin-experimental` bundle the app loads over its engine socket, one chunk per dynamic `import()` with
 * the manifest the app's loader reads beside it, the types for that bundle, and the three halves a `hooks` declaration
 * produces - the file the host page's own bundler loads, the copy inlined into a host entry, and the file that runs
 * inside the bundler. The author writes no packaging: the format, the chunk names and the modules the app provides are
 * this plugin's business, not theirs.
 *
 * The engine entry is the module the host bundler hands to `transform` that declares a `defineBundlerHook` call on its
 * definition, so an author names that entry only to their own bundler and never here; a module that merely imports or
 * mentions `defineBundlerHook` declares nothing and is not it, and two modules that both declare one fail the build
 * naming both, because a plugin has one engine definition.
 *
 * Every artefact is written beside the `outFile`, by this plugin, and never handed to the host build's output: a
 * plugin added to an app's own build puts its bundle, manifest, types and halves where the engine resolves them and
 * leaves the app's output exactly as it was, so an app needs no second config to build the plugins it carries.
 *
 * A definition that declares `hooks` is split: the bundle's entry keeps the declarations and exports `__splitSetup`,
 * which the app awaits to get the real `setup` out of its own chunk, so the declarations load without the setup's code.
 * The app provides one copy of Effect, Solid, zod and the plugin APIs, so those stay external and another module of
 * them fails the build; a `node:` module reaching the page half fails it too, because what hooks injects runs in the
 * host page.
 *
 * @param options - The plugin's root, its engine entry, its browser entry and the bundle to write, each with a
 *   convention default.
 * @returns The plugin, for every bundler unplugin serves.
 *
 * @example
 * ```ts
 * // tsdown.config.ts
 * export default defineConfig({entry: ['src/index.ts'], plugins: [experimental.rolldown()]})
 * ```
 */
export const experimental: UnpluginInstance<ExperimentalOptions | undefined> = createUnplugin<
  ExperimentalOptions | undefined
>((options = {}) => {
  const emission = resolvedEmission(options)
  const found: {engine: Engine | undefined} = {engine: undefined}

  return {
    name: 'conciv-experimental',
    enforce: 'pre',
    transform(code: string, id: string) {
      if (!code.includes(MARKER)) return undefined

      const file = path.resolve(modulePath(id))
      const lang = langOfFile(file)

      if (!declaresBundlerHook(code, lang)) return undefined

      const already = found.engine

      if (already !== undefined && already.file !== file) this.error(twoDefinitions(already.file, file))

      found.engine = {code, file, lifted: true}

      const lifted = engineWithoutHooks({code, lang})

      return lifted === undefined ? undefined : {code: lifted, map: null}
    },
    buildStart: () => emitHalves(emission, diskDefinition(emission.entry)),
    buildEnd: () => emitArtefacts(emission, found.engine ?? diskDefinition(emission.entry)),
    vite: {
      configureServer: () => emitArtefacts(emission, diskDefinition(emission.entry)),
    },
  }
})
