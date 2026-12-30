import {PageTools} from './tools.js'
import {toolErrors} from '@conciv/errors'
import {makePageHooks} from './bundler.js'
import {PageConnection} from './connection.js'
import {Effect, FileSystem, Path} from 'effect'
import {makeSymbolicator} from './symbolicate.js'
import {addPictures, makeGrabStore} from './grabs.js'
import {Log, Plugin} from '@conciv/backend-plugin-api/effect'

export default Plugin.define({
  id: 'conciv.page',
  effect: (ctx) =>
    Effect.gen(function* () {
      const config = yield* ctx.bundler.config().pipe(
        Effect.catchIf(toolErrors.BUNDLER_UNAVAILABLE.is, () => Effect.succeed(undefined)),
        Effect.orDie,
      )
      if (config?.plugins.includes('conciv:plugins')) {
        const appRoot = yield* Effect.cached(
          ctx.bundler.config().pipe(
            Effect.map((served): string | null => served.root),
            Effect.catchCause((cause) =>
              Log.warn('No dev server said where the app root is, so the page bridge is not installed.', {cause}).pipe(
                Effect.as(null),
              ),
            ),
          ),
        )
        const bippy = yield* Effect.cached(
          ctx.bundler.resolve('bippy', `${ctx.location.directory}/`).pipe(
            Effect.map((found): string | null => found.id),
            Effect.catchCause((cause) =>
              Log.warn('The dev server could not resolve bippy, so the React bridge is not installed.', {cause}).pipe(
                Effect.as(null),
              ),
            ),
          ),
        )
        yield* ctx.bundler.transform((editor) =>
          editor.add(makePageHooks({appRoot: () => appRoot, bippy: () => bippy}), {enforce: 'pre'}),
        )
      }
      const symbolicator = yield* makeSymbolicator({root: ctx.location.directory})
      const grabs = makeGrabStore({
        fileSystem: yield* FileSystem.FileSystem,
        path: yield* Path.Path,
        root: ctx.location.directory,
      })
      const connection = yield* PageConnection.make(ctx, symbolicator, grabs)
      yield* PageTools.register(ctx, connection, symbolicator)
      yield* ctx.session.hook('prompt', addPictures(grabs))
    }),
})
