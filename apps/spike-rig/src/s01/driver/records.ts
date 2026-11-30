import {z} from 'zod'
import {RebaseRecordSchema, TurnRecordSchema} from '../turn-log.js'

const I10_TOOL_NAMES = ['spec_context', 'spec_record', 'overlay_preview', 'page_query'] as const

const MCP_PREFIX = /^mcp__[^_]+(?:_[^_]+)*__/u

const PATH_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/u

export const PathSegmentSchema = z
  .string()
  .regex(PATH_SEGMENT, 'must be one path segment of letters, digits and . _ : -')

export const DriverRebaseRecordSchema = RebaseRecordSchema.extend({siteKey: PathSegmentSchema})

export const DriverLineSchema = z.discriminatedUnion('kind', [TurnRecordSchema, DriverRebaseRecordSchema])

export type DriverRebaseRecord = z.infer<typeof DriverRebaseRecordSchema>
export type DriverLine = z.infer<typeof DriverLineSchema>

function isI10Name(name: string): name is (typeof I10_TOOL_NAMES)[number] {
  return I10_TOOL_NAMES.some((known) => known === name)
}

export function canonicalToolName(rawName: string): string {
  const stripped = rawName.replace(MCP_PREFIX, '')
  return isI10Name(stripped) ? stripped : `other:${rawName}`
}

export function isCanonicalToolName(name: string): boolean {
  return isI10Name(name) || (name.startsWith('other:') && name.length > 'other:'.length)
}
