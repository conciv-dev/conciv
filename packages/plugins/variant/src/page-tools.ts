import type {Tool} from '@conciv/backend-plugin-api'

const PAGE_NAMESPACE = 'page'

export const PAGE_SKILL_ID = 'page'

type Options = Pick<Tool.Info, 'options'>

export function isPageTool(tool: Options): boolean {
  const namespace = tool.options?.namespace
  return (
    tool.options?.permission === PAGE_NAMESPACE ||
    namespace === PAGE_NAMESPACE ||
    namespace?.startsWith(`${PAGE_NAMESPACE}.`) === true
  )
}
