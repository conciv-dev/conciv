import {z} from 'zod'
import type {ToolCallState as LibraryToolCallState} from '@tanstack/ai/client'
import {
  isContentPartArray,
  type ContentPart as LibraryContentPart,
  type ModelMessage as LibraryModelMessage,
  type ThinkingPart as LibraryThinkingPart,
  type ToolCallPart as LibraryToolCallPart,
  type ToolResultPart as LibraryToolResultPart,
  type MessagePart,
  type UIMessage,
  uiMessageToModelMessages,
} from '@tanstack/ai'

export {generateMessageId} from '@tanstack/ai'

export type {ActivityRecord} from '@tanstack/ai'

export type ChatMessage = Omit<UIMessage, 'metadata'> & {metadata?: ChatMetadata}

export type ChatPart = MessagePart

export type ToolCallPart = LibraryToolCallPart

export type ToolResultPart = LibraryToolResultPart

export type ThinkingPart = LibraryThinkingPart

export type ToolCallState = LibraryToolCallState

export type ModelMessage = Omit<LibraryModelMessage, 'metadata'> & {metadata?: ChatMetadata}

export type ContentPart = LibraryContentPart

export type AttachmentDocumentPart = {type: 'document'; source: {type: 'data'; mimeType: string; value: string}}

export type SendContent = {content: string | ContentPart[]; id?: string; metadata?: ChatMetadata}

const CompactionMetadataSchema = z.object({conciv: z.object({compaction: z.literal(true)})})

const SyntheticMetadataSchema = z.object({
  conciv: z.object({
    synthetic: z.object({
      description: z.string().optional(),
      metadata: z.record(z.string(), z.unknown()).optional(),
    }),
  }),
})

export const OutsideCallMetadataSchema = z.object({
  conciv: z.object({origin: z.literal('hub'), client: z.string().nullable(), run: z.string().optional()}),
})

const UiAgentOriginMetadataSchema = z.object({conciv: z.object({origin: z.literal('ui-agent')})})

const ImportedHarnessMetadataSchema = z.object({conciv: z.object({harnessId: z.string()})})

export type OutsideCallMetadata = z.infer<typeof OutsideCallMetadataSchema>

export function isMetadataRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isOutsideCallMetadata(value: unknown): value is OutsideCallMetadata {
  if (!isMetadataRecord(value) || !('conciv' in value)) return false
  const conciv = value.conciv
  if (!isMetadataRecord(conciv)) return false
  if (!('origin' in conciv) || conciv.origin !== 'hub') return false
  if (!('client' in conciv) || (typeof conciv.client !== 'string' && conciv.client !== null)) return false
  return !('run' in conciv) || typeof conciv.run === 'string' || conciv.run === undefined
}

const OUTSIDE_CALL_MESSAGE_PREFIX = 'call-'

export function outsideCallMessageId(callId: string): string {
  return `${OUTSIDE_CALL_MESSAGE_PREFIX}${callId}`
}

export function isOutsideCallMessageId(messageId: string | undefined): boolean {
  return messageId?.startsWith(OUTSIDE_CALL_MESSAGE_PREFIX) ?? false
}

export const NoteCommentSchema = z.object({
  type: z.literal('note'),
  origin: z.string(),
  label: z.string(),
  title: z.string().optional().catch(undefined),
  subtitle: z.string().optional().catch(undefined),
  icon: z.string(),
  subject: z.string(),
  href: z.string().optional().catch(undefined),
  live: z
    .object({subject: z.string(), href: z.string().optional().catch(undefined)})
    .optional()
    .catch(undefined),
  comment: z.string(),
})

export type NoteComment = z.infer<typeof NoteCommentSchema>

const PromptAttachmentReferenceSchema = z.object({name: z.string(), mime: z.string(), path: z.string()})

function decodedList<Item extends z.ZodType>(item: Item) {
  return z.array(item.nullable().catch(null)).transform((items) => items.filter((entry) => entry !== null))
}

const PromptPresentationSchema = z.object({
  displayText: z.string(),
  comments: decodedList(NoteCommentSchema),
  attachments: decodedList(PromptAttachmentReferenceSchema).catch([]),
})

export const ChatMetadataSchema = z.looseObject({
  ...PromptPresentationSchema.partial().shape,
  conciv: z
    .union([
      CompactionMetadataSchema.shape.conciv,
      SyntheticMetadataSchema.shape.conciv,
      OutsideCallMetadataSchema.shape.conciv,
      UiAgentOriginMetadataSchema.shape.conciv,
      ImportedHarnessMetadataSchema.shape.conciv,
    ])
    .optional(),
})

export type ChatMetadata = z.infer<typeof ChatMetadataSchema>

export const ToolCallTimeSchema = z.object({start: z.number().optional(), end: z.number().optional()})

const PartPermissionSchema = z.object({
  always: z.boolean().optional(),
  reply: z.enum(['once', 'always']).optional(),
})

const StoppedCallSchema = z.object({stopped: z.literal(true)})

const PartOriginSchema = z.union([OutsideCallMetadataSchema.shape.conciv, StoppedCallSchema])

const ChatPartMetadataSchema = z.looseObject({
  conciv: PartOriginSchema.optional(),
  time: ToolCallTimeSchema.optional(),
  permission: PartPermissionSchema.optional(),
  parentToolCallId: z.string().optional(),
  sandboxObserved: z.literal(true).optional(),
  modelOnly: z.boolean().optional(),
})

const ChatPartResultMetadataSchema = z.looseObject({
  conciv: PartOriginSchema.optional(),
  time: ToolCallTimeSchema.optional(),
})

const StatedPartSchema = z.looseObject({
  metadata: ChatPartMetadataSchema.optional(),
  resultMetadata: ChatPartResultMetadataSchema.optional(),
})

export const ChatPartsSchema = z.array(
  z
    .unknown()
    .pipe(StatedPartSchema)
    .transform((part): unknown => part),
)

export function syntheticIn(metadata: ChatMetadata | undefined) {
  const conciv = metadata?.conciv
  return conciv !== undefined && 'synthetic' in conciv ? conciv.synthetic : undefined
}

export type QueuedMessage = {id: string; content: string | SendContent; createdAt: number}

export function toModelMessages(messages: readonly ChatMessage[]): ModelMessage[] {
  return messages.flatMap(uiMessageToModelMessages)
}

export function isContentParts(value: unknown): value is ContentPart[] {
  return isContentPartArray(value)
}

const ImagePartSchema = z.looseObject({
  type: z.literal('image'),
  source: z.looseObject({type: z.literal('data'), value: z.string(), mimeType: z.string()}),
})

type ImagePart = z.infer<typeof ImagePartSchema>

const IMAGE_STUB = {type: 'image', sent: 'as an image block beside this text'}

export function imagesIn(value: unknown): ImagePart[] {
  const image = ImagePartSchema.safeParse(value)
  if (image.success) return [image.data]
  if (Array.isArray(value)) return value.flatMap(imagesIn)
  return isRecord(value) ? Object.values(value).flatMap(imagesIn) : []
}

export function withoutImages(value: unknown): unknown {
  if (ImagePartSchema.safeParse(value).success) return IMAGE_STUB
  if (Array.isArray(value)) return value.map(withoutImages)
  if (!isRecord(value)) return value
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, withoutImages(entry)]))
}

export function imageBlocks(images: readonly ImagePart[]): {type: 'image'; data: string; mimeType: string}[] {
  return images.map(({source}) => ({type: 'image', data: source.value, mimeType: source.mimeType}))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
