import {Schema} from 'effect'
import {statics} from '@conciv/protocol/schema'
import type {Maker} from '@conciv/protocol/schema/identifier'

export const MarkerId = Schema.String.check(Schema.isStartingWith('mrk_')).pipe(
  Schema.brand('Marker.ID'),
  Schema.annotate({identifier: 'Marker.ID'}),
  statics((schema) => ({create: (ids: Maker) => schema.make('mrk_' + ids.ascending())})),
)
export type MarkerId = typeof MarkerId.Type
