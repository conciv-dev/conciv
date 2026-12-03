import {z} from 'zod'
import {keyBy, mapValues} from 'es-toolkit'
import {
  GrabId,
  Operations,
  type Action,
  type Command,
  type Method,
  type Operation,
  type PageQueueResult,
} from '@conciv/protocol/page'
import {pageErrors} from './errors/errors.js'

export const PAGE_NAMESPACE = 'page'
export const GRAB_NOTE_ORIGIN = 'page'
const GRAB_HREF_PREFIX = 'page-grab:'

export function grabHref(id: GrabId): string {
  return `${GRAB_HREF_PREFIX}${id}`
}

export function readGrabId(href: string | undefined): GrabId[] {
  const parsed = GrabId.safeParse(href?.startsWith(GRAB_HREF_PREFIX) ? href.slice(GRAB_HREF_PREFIX.length) : undefined)
  return parsed.success ? [parsed.data] : []
}

export const PageChangeEntrySchema = z.object({
  seq: z.number(),
  ts: z.number(),
  verb: z.string(),
  ref: z.string().optional(),
  selector: z.string().optional(),
  args: z.record(z.string(), z.unknown()),
})
export type PageChangeEntry = z.infer<typeof PageChangeEntrySchema>

export type PageCommand = Omit<Command, 'action'> & {readonly action: Action}

type CliEntry = {
  readonly asks: ((input: unknown) => AskedPermission) | undefined
}

type AskedPermission = {readonly action: string; readonly resources: readonly string[]}

export const CliTools: Readonly<Record<string, CliEntry>> = mapValues(
  keyBy(Operations, (entry) => entry.name),
  (entry): CliEntry => ({
    asks:
      entry.name === 'eval'
        ? (input: unknown): AskedPermission => ({action: 'page_eval', resources: [entry.input.parse(input).code]})
        : undefined,
  }),
)

type NamedOperation<Name extends Method> = Extract<Operation, {readonly name: Name}>

export const PAGE_TOOL_PREFIX = `${PAGE_NAMESPACE}_`

export const PAGE_ACT_TOOL_NAMES: readonly string[] = Operations.filter((operation) => operation.mutating).map(
  (operation) => `${PAGE_TOOL_PREFIX}${operation.name}`,
)

export function pageOperation<const Name extends Method>(name: Name): NamedOperation<Name> {
  const operation = Operations.find((candidate): candidate is NamedOperation<Name> => candidate.name === name)
  if (operation === undefined) throw pageErrors.OPERATION_UNKNOWN({name})
  return operation
}

export function pageVerbOfTool(name: string): string {
  if (!name.startsWith(PAGE_TOOL_PREFIX)) throw pageErrors.NOT_A_PAGE_TOOL({name})
  return name.slice(PAGE_TOOL_PREFIX.length)
}

export function queueNotice(result: PageQueueResult): string {
  return `queue ${result.queueId} ${result.status}: ${result.played} played, ${result.failed} failed\n${JSON.stringify(result)}`
}
