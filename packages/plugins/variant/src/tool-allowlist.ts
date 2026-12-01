export const VARIANT_TOOL_ALLOWLIST: readonly string[] = [
  'discover_tools',
  'execute_typescript',
  'overlay_preview',
  'page_query',
  'skill',
  'spec_context',
  'spec_record',
  'wait_jobs',
]

export const PAGE_SKILL_ID = 'page'

export function isAllowedInVariantMode(toolId: string): boolean {
  return VARIANT_TOOL_ALLOWLIST.includes(toolId)
}
