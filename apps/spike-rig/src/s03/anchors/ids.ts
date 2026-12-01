import {z} from 'zod'

export const SiteKeySchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/)
export const OpIdSchema = z.string().regex(/^r\d{3}\.\d+$/)
export const AnchorStatusSchema = z.enum(['applied', 'moved', 'missing'])
