import type {Plugin} from '@conciv/backend-plugin-api/effect/plugin'
import reactHookSource from './.generated/react-hook.js'

export const pagePrelude: Pick<Plugin, 'id' | 'enforce' | 'prelude'> = {
  id: 'conciv.page',
  enforce: 'pre',
  prelude: () => reactHookSource,
}
