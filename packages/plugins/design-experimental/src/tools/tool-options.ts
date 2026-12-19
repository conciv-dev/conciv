import type * as Tool from '@conciv/protocol/schema/tool'

export const DESIGN_NAMESPACE = 'design'

export const DESIGN_NAMESPACE_DESCRIPTION =
  'The Figma design the page is built from: read a region as hints, check the page against it, query what paired.'

export const DESIGN_TOOL_OPTIONS = {namespace: DESIGN_NAMESPACE, codemode: false} satisfies Tool.Options
