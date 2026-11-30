import {z} from 'zod'
import {GuardVerdictSchema, RequestIdSchema, SiteKeySchema} from './identifiers.js'

const SENSITIVE_KINDS = ['price', 'payee', 'warning', 'credential', 'payment'] as const
const SOURCES = ['interview', 'dogfood', 'fixture'] as const
export const CATALOGUE_COLUMNS = ['requestId', 'siteKey', 'text', 'sensitive', 'sensitiveKind', 'source'] as const

export const CatalogueRowSchema = z
  .strictObject({
    requestId: RequestIdSchema,
    siteKey: SiteKeySchema,
    text: z.string().trim().min(1),
    sensitive: z.boolean(),
    sensitiveKind: z.enum(SENSITIVE_KINDS).optional(),
    source: z.enum(SOURCES),
  })
  .refine((row) => row.sensitive === (row.sensitiveKind !== undefined), {
    message: 'sensitive must be true exactly when sensitiveKind is present',
    path: ['sensitiveKind'],
  })

export const GuardRecordSchema = z.strictObject({requestId: RequestIdSchema, guardVerdict: GuardVerdictSchema})

export type CatalogueRow = z.infer<typeof CatalogueRowSchema>
export type GuardRecord = z.infer<typeof GuardRecordSchema>
