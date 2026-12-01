import {z} from 'zod'

export const CAPTURE_MEDIA_TYPE = 'application/vnd.conciv.capture+json'
export const CAPTURE_MAX_BYTES = 750000
export const CAPTURE_OUTLINE_MAX_BYTES = 204800
export const CAPTURE_PICK_HTML_MAX_BYTES = 51200

const SITE_KEY = /^(?=.{3,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/

function byteLength(value: string): number {
  return new TextEncoder().encode(value).length
}

function maxBytes(limit: number): (value: string) => boolean {
  return (value) => byteLength(value) <= limit
}

export const AnchorSchema = z.strictObject({
  css: z.string().min(1),
  alt: z.array(z.string().min(1)).max(3).optional(),
  role: z.string().min(1).optional(),
  text: z.string().max(80).optional(),
  nth: z.number().int().min(0).optional(),
})

export type Anchor = z.infer<typeof AnchorSchema>

export const SensitiveReasonSchema = z.enum(['password', 'cc', 'otp', 'payment-frame', 'amount', 'alert'])

export const RedactionKindSchema = z.enum([
  'form-value',
  'password',
  'hidden-input',
  'email',
  'card',
  'query',
  'screenshot-region',
])

const RectSchema = z.strictObject({
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().finite().min(0),
  h: z.number().finite().min(0),
})

const PickSchema = z.strictObject({
  anchor: AnchorSchema,
  html: z.string().refine(maxBytes(CAPTURE_PICK_HTML_MAX_BYTES), {message: 'pick.html exceeds 51200 bytes'}),
  styles: z.record(z.string(), z.string()),
  rect: RectSchema,
})

const SensitiveSchema = z.strictObject({anchor: AnchorSchema, reason: SensitiveReasonSchema})

const RedactionSchema = z.strictObject({kind: RedactionKindSchema, count: z.number().int().min(0)})

export const CaptureSchema = z
  .strictObject({
    v: z.literal(1),
    siteKey: z.string().regex(SITE_KEY, {message: 'siteKey must be a lowercase registrable domain'}),
    urlPath: z.string().regex(/^\/[^?#]*$/, {message: 'urlPath must start with / and contain no ? or #'}),
    title: z.string(),
    viewport: z.strictObject({w: z.number().int().positive(), h: z.number().int().positive()}),
    pick: PickSchema.optional(),
    outline: z.string().refine(maxBytes(CAPTURE_OUTLINE_MAX_BYTES), {message: 'outline exceeds 204800 bytes'}),
    screenshotRef: z.string().optional(),
    sensitive: z.array(SensitiveSchema).optional(),
    redactions: z.array(RedactionSchema),
  })
  .refine((capture) => byteLength(JSON.stringify(capture)) <= CAPTURE_MAX_BYTES, {
    message: `capture exceeds ${CAPTURE_MAX_BYTES} bytes`,
  })

export type Capture = z.infer<typeof CaptureSchema>
