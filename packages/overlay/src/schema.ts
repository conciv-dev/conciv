import {AnchorSchema, type Anchor} from '@conciv/grab/capture'
import {z} from 'zod'

export {AnchorSchema, type Anchor}

export const OVERLAY_MAX_OPS = 200
export const OVERLAY_CSS_MAX_BYTES = 65536
export const OVERLAY_HTML_MAX_BYTES = 51200
export const OVERLAY_MAX_BYTES = 262144

const OP_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/
const CSS_PROPERTY = /^(?:--[A-Za-z0-9_-]+|-?[a-z][a-z0-9]*(?:-[a-z0-9]+)*)$/
const CLASS_TOKEN = /^\S+$/
const CSS_ESCAPE = /\\(?:([0-9a-fA-F]{1,6})\s?|([^\n]))/g
const CSS_URL = /url\(\s*(['"]?)([^)]*)/gi
const CSS_BLOCKED_FUNCTION = /(?:^|[^a-z0-9-])(?:-webkit-)?(?:image-set|image|src|expression)\s*\(/i
const CSS_IMPORT = /@import/i

function byteLength(value: string): number {
  return new TextEncoder().encode(value).length
}

function decodeCssEscapes(value: string): string {
  return value.replace(CSS_ESCAPE, (_match, hex: string | undefined, literal: string | undefined) => {
    if (hex === undefined) return literal ?? ''
    const codePoint = Number.parseInt(hex, 16)
    return codePoint === 0 || codePoint > 0x10ffff ? '�' : String.fromCodePoint(codePoint)
  })
}

function stripCssComments(css: string): string {
  let out = ''
  let position = 0
  for (;;) {
    const open = css.indexOf('/*', position)
    const close = open === -1 ? -1 : css.indexOf('*/', open + 2)
    if (close === -1) return out + css.slice(position)
    out += css.slice(position, open)
    position = close + 2
  }
}

function readCssUrls(css: string): string[] {
  return Array.from(css.matchAll(CSS_URL), (match) => (match[2] ?? '').trim())
}

export function isSafeCss(css: string): boolean {
  const flat = decodeCssEscapes(stripCssComments(css))
  if (CSS_IMPORT.test(flat)) return false
  if (CSS_BLOCKED_FUNCTION.test(flat)) return false
  return readCssUrls(flat).every((url) => /^data:/i.test(url))
}

const CssSchema = z
  .string()
  .refine((css) => byteLength(css) <= OVERLAY_CSS_MAX_BYTES, {message: 'css exceeds 65536 bytes'})
  .refine(isSafeCss, {message: 'css may not use @import, and url() may only use data:'})

const OpIdSchema = z.string().regex(OP_ID, {message: 'op id must be kebab-case'})

const PositionSchema = z.enum(['before', 'after', 'prepend', 'append'])

const RouteSchema = z.string().min(1).max(512)

const HtmlSchema = z.string().refine((html) => byteLength(html) <= OVERLAY_HTML_MAX_BYTES, {
  message: 'html exceeds 51200 bytes',
})

const StyleValueSchema = z.string().refine(isSafeCss, {message: 'style value may not use @import or remote url()'})

const OpBase = {id: OpIdSchema, route: RouteSchema.optional(), observe: z.boolean().optional()}

export const SET_ATTR_NAMES = ['title', 'aria-label', 'alt', 'class', 'dir', 'lang'] as const

export const OpSchema = z.discriminatedUnion('kind', [
  z.strictObject({...OpBase, kind: z.literal('hide'), target: AnchorSchema}),
  z.strictObject({...OpBase, kind: z.literal('setText'), target: AnchorSchema, text: z.string()}),
  z.strictObject({
    ...OpBase,
    kind: z.literal('setAttr'),
    target: AnchorSchema,
    name: z.enum(SET_ATTR_NAMES),
    value: z.string(),
  }),
  z.strictObject({
    ...OpBase,
    kind: z.literal('addClass'),
    target: AnchorSchema,
    class: z.string().regex(CLASS_TOKEN),
  }),
  z.strictObject({
    ...OpBase,
    kind: z.literal('removeClass'),
    target: AnchorSchema,
    class: z.string().regex(CLASS_TOKEN),
  }),
  z.strictObject({
    ...OpBase,
    kind: z.literal('setStyle'),
    target: AnchorSchema,
    props: z.record(z.string().regex(CSS_PROPERTY), StyleValueSchema),
  }),
  z.strictObject({
    ...OpBase,
    kind: z.literal('insert'),
    target: AnchorSchema,
    position: PositionSchema,
    html: HtmlSchema,
  }),
  z.strictObject({
    ...OpBase,
    kind: z.literal('move'),
    target: AnchorSchema,
    to: AnchorSchema,
    position: PositionSchema,
  }),
])

export type Op = z.infer<typeof OpSchema>

export const OP_KINDS = OpSchema.options.map((option) => option.shape.kind.value)

function hasUniqueIds(ops: readonly Op[]): boolean {
  return new Set(ops.map((op) => op.id)).size === ops.length
}

export const OverlaySchema = z
  .strictObject({
    v: z.literal(1),
    css: CssSchema.optional(),
    ops: z.array(OpSchema).max(OVERLAY_MAX_OPS),
    routes: z.array(RouteSchema).optional(),
    essential: z.array(OpIdSchema).optional(),
  })
  .refine((overlay) => hasUniqueIds(overlay.ops), {message: 'op ids must be unique', path: ['ops']})
  .refine(
    (overlay) => {
      const ids = new Set(overlay.ops.map((op) => op.id))
      return (overlay.essential ?? []).every((id) => ids.has(id))
    },
    {message: 'essential must name existing op ids', path: ['essential']},
  )
  .refine((overlay) => byteLength(JSON.stringify(overlay)) <= OVERLAY_MAX_BYTES, {
    message: `overlay exceeds ${OVERLAY_MAX_BYTES} bytes`,
  })

export type Overlay = z.infer<typeof OverlaySchema>

export const overlayJsonSchema = z.toJSONSchema(OverlaySchema)
