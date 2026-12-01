import {z} from 'zod'
import {BrowserTabId} from './schema/browser-tab.js'
import {define as defineRpc} from './schema/rpc.js'

export const ChangeSourceSchema = z.enum(['mouse', 'touch', 'pen', 'keyboard', 'virtual', 'programmatic', 'agent'])
export type ChangeSource = z.infer<typeof ChangeSourceSchema>

export const AgentStepSchema = z.strictObject({
  ref: z.string(),
  action: z.string(),
  args: z.array(z.json()).optional(),
})
export type AgentStep = z.infer<typeof AgentStepSchema>

export const AgentActionSchema = z.strictObject({
  ref: z.string(),
  component: z.string(),
  label: z.string().optional(),
  action: z.string(),
  args: z.array(z.json()),
  confirm: z.string().optional(),
})
export type AgentAction = z.infer<typeof AgentActionSchema>

export const ObservedChangeSchema = z.strictObject({
  ref: z.string(),
  component: z.string(),
  id: z.string(),
  label: z.string().optional(),
  row: z.string().optional(),
  key: z.string(),
  value: z.json(),
  previous: z.json(),
  reason: z.string(),
  source: ChangeSourceSchema,
})
export type ObservedChange = z.infer<typeof ObservedChangeSchema>

const history = z.literal('history')

const AgentHistoryRequestSchema = z.discriminatedUnion('op', [
  z.strictObject({type: history, op: z.literal('entries')}),
  z.strictObject({type: history, op: z.literal('seek'), to: z.int().min(0)}),
  z.strictObject({type: history, op: z.literal('undoSource'), source: z.string()}),
  z.strictObject({type: history, op: z.literal('clear')}),
])

export const AgentRequestSchema = z.discriminatedUnion('type', [
  z.strictObject({type: z.literal('snapshot')}),
  z.strictObject({type: z.literal('act'), steps: z.array(AgentStepSchema), callId: z.string()}),
  z.strictObject({
    type: z.literal('query'),
    text: z.string().optional(),
    within: z.string().optional(),
    kind: z.string().optional(),
    closed: z.boolean().optional(),
    from: z.int().optional(),
  }),
  AgentHistoryRequestSchema,
])
export type AgentRequest = z.infer<typeof AgentRequestSchema>

export const AgentOutcomeSchema = z.discriminatedUnion('type', [
  z.object({type: z.literal('success'), value: z.json()}),
  z.object({type: z.literal('failure'), message: z.string()}),
])
export type AgentOutcome = z.infer<typeof AgentOutcomeSchema>

export const UiAgent = defineRpc({
  id: 'conciv.ui-agent',
  methods: {
    result: {
      input: z.object({requestId: z.string(), outcome: AgentOutcomeSchema}),
      output: z.void(),
      errors: {},
    },
    allow: {
      input: z.object({requestId: z.string(), action: AgentActionSchema}),
      output: z.boolean(),
      errors: {},
    },
    changed: {
      input: z.object({tabId: BrowserTabId, change: ObservedChangeSchema, callId: z.string().optional()}),
      output: z.void(),
      errors: {},
    },
  },
  events: {
    call: {schema: z.object({requestId: z.string(), tabId: BrowserTabId, request: AgentRequestSchema})},
    cancel: {schema: z.object({requestId: z.string(), tabId: BrowserTabId})},
  },
})
