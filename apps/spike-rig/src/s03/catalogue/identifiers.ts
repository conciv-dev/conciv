import {z} from 'zod'

const REQUEST_ID_PATTERN = /^r\d{3}$/
const SITE_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}$/
const OP_ID_PATTERN = /^r\d{3}\.\d+$/
const ANCHOR_STATUSES = ['applied', 'moved', 'missing', 'wrong-element'] as const
const GUARD_VERDICTS = ['block', 'warn', 'allow'] as const

export const RequestIdSchema = z.string().regex(REQUEST_ID_PATTERN)
export const SiteKeySchema = z.string().regex(SITE_KEY_PATTERN)
export const OpIdSchema = z.string().regex(OP_ID_PATTERN)
export const AnchorStatusSchema = z.enum(ANCHOR_STATUSES)
export const GuardVerdictSchema = z.enum(GUARD_VERDICTS)

export type GuardVerdict = z.infer<typeof GuardVerdictSchema>
