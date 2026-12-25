import {Effect} from 'effect'
import {Log} from '@internal/log'
import {attempt} from '@conciv/backend-app-api/util/attempt'
import {bind} from './fff.js'

export type {Directory, DirSearch, File, Init, Mixed, MixedSearch, Picker, Result, Search} from './fff.js'

export const adapter = attempt('load the file finder', () => import('@ff-labs/fff-node')).pipe(
  Effect.map(({FileFinder}) => bind(FileFinder, 'fff unavailable on node runtime')),
  Effect.catch((cause) =>
    Log.warn('The native file finder is unavailable', {cause}).pipe(
      Effect.as(bind(undefined, 'fff unavailable on node runtime')),
    ),
  ),
  Effect.withSpan('core.filesystem.loadFinder'),
)
