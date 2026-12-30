import {PageTools} from './tools.js'
import {pageHooks} from './bundler.js'
import {PageConnection} from './connection.js'
import {Effect, FileSystem, Path} from 'effect'
import {makeSymbolicator} from './symbolicate.js'
import {addPictures, makeGrabStore} from './grabs.js'
import {Plugin} from '@conciv/backend-plugin-api/effect'

export default Plugin.define({
  id: 'conciv.page',
  effect: (ctx) =>
    Effect.gen(function* () {
      yield* ctx.bundler.transform((editor) => editor.add(pageHooks, {enforce: 'pre'}))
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
