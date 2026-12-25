import {Effect, FileSystem, Path} from 'effect'
import {Plugin} from '@conciv/backend-plugin-api/effect'
import {PageConnection} from './connection.js'
import {addPictures, makeGrabStore} from './grabs.js'
import {PageTools} from './tools.js'
import {makeSymbolicator} from './symbolicate.js'
import {pagePrelude} from './prelude.js'

export default Plugin.define({
  ...pagePrelude,
  effect: (ctx) =>
    Effect.gen(function* () {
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
