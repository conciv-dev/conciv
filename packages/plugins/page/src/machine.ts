import {TABS_LIST_TOOLS} from '@conciv/errors'
import {Tool} from '@conciv/backend-plugin-api'

export const ACCESS = [{action: 'page', resource: '*'}] as const

export function disconnectedBeforeDispatch() {
  return Tool.toolError({
    message: `[page.disconnected] The page disconnected before this action was sent; no action ran. List the tabs ${TABS_LIST_TOOLS} once the page is open again.`,
  })
}
