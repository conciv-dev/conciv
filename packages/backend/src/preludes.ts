import {pagePrelude} from '@internal/plugin-page/prelude'
import type {Plugin} from '@conciv/backend-plugin-api/effect/plugin'

export const builtinPreludes: readonly Pick<Plugin, 'id' | 'enforce' | 'prelude'>[] = [pagePrelude]
