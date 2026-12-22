import {Tool} from '@conciv/backend-plugin-api'

export const ACCESS = [{action: 'page', resource: '*'}] as const

export const TABS_LIST_TOOLS = '(browser_tabs.list in the chat, list_tabs over MCP)'

export function disconnectedBeforeDispatch() {
  return Tool.toolError({
    message: `[page.disconnected] The page disconnected before this action was sent; no action ran. List the tabs ${TABS_LIST_TOOLS} once the page is open again.`,
  })
}
