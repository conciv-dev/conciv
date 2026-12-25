import {z} from 'zod'

export const GRANT_LABEL_MAX_LENGTH = 120

export const PageUrlSchema = z
  .string()
  .refine((value) => URL.canParse(value) && ['http:', 'https:'].includes(new URL(value).protocol), {
    message: 'expected an http or https page URL',
    abort: true,
  })

export const BrowserGrantSchema = z.object({
  label: z.string().min(1).max(GRANT_LABEL_MAX_LENGTH),
  origin: PageUrlSchema.overwrite((value) => new URL(value).origin),
})

export function browserGrantRequester(named: {label: string; origin: string}): {browser: string; origin: string} {
  return {browser: named.label, origin: named.origin}
}
