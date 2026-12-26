import {z} from 'zod'

export const GRANT_LABEL_MAX_LENGTH = 120

export const GRANT_TTL_DEFAULT_MS = 60 * 60 * 1000

export const GRANT_TTL_MAX_MS = 30 * 24 * 60 * 60 * 1000

export const PageUrlSchema = z
  .string()
  .refine((value) => URL.canParse(value) && ['http:', 'https:'].includes(new URL(value).protocol), {
    message: 'expected an http or https page URL',
    abort: true,
  })

export const BrowserGrantSchema = z.object({
  label: z.string().min(1).max(GRANT_LABEL_MAX_LENGTH),
  origin: PageUrlSchema.overwrite((value) => new URL(value).origin),
  ttlMs: z.number().int().positive().max(GRANT_TTL_MAX_MS).default(GRANT_TTL_DEFAULT_MS),
})

export function browserGrantRequester(named: {label: string; origin: string; ttlMs?: number}): {
  browser: string
  origin: string
  ttlMs?: number
} {
  return {browser: named.label, origin: named.origin, ttlMs: named.ttlMs}
}
