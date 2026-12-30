import {Schema} from 'effect'
import {statics} from '@conciv/protocol/schema'
import type {Maker} from '@conciv/protocol/schema/identifier'

export const RunId = Schema.String.check(Schema.isStartingWith('run_')).pipe(
  Schema.brand('Run.ID'),
  Schema.annotate({identifier: 'Run.ID'}),
  statics((schema) => ({create: (ids: Maker) => schema.make('run_' + ids.ascending())})),
)
export type RunId = typeof RunId.Type
