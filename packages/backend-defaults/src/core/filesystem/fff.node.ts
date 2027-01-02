import {Effect} from 'effect'
import {bind} from './fff.js'
import {Log} from '@internal/log/effect'
import {causeFrom, engineErrors} from '@conciv/errors'

export type {Directory, DirSearch, File, Init, Mixed, MixedSearch, Picker, Result, Search} from './fff.js'

export const adapter = Effect.tryPromise({
  try: () => import('@ff-labs/fff-node'),
  catch: (cause: unknown) => engineErrors.MODULE_LOAD_FAILED({step: 'load the file finder', ...causeFrom(cause)}),
}).pipe(
  Effect.map(({FileFinder}) => bind(FileFinder, 'fff unavailable on node runtime')),
  Effect.catch((cause) =>
    Log.warn('The native file finder is unavailable', {cause}).pipe(
      Effect.as(bind(undefined, 'fff unavailable on node runtime')),
    ),
  ),
  Effect.withSpan('core.filesystem.loadFinder'),
)
