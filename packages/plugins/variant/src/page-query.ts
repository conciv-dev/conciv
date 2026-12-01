import {CaptureSchema, type Anchor, type Capture} from '@conciv/grab/capture'
import type {PageQueryOutput} from './contracts/tools.js'

export type CaptureRequest = {anchor?: Anchor; reason: string; sessionId: string}

export type CaptureProvider = (request: CaptureRequest) => Promise<Capture | undefined>

export const declineCapture: CaptureProvider = () => Promise.resolve(undefined)

export type PageQueryAnswer = {output: PageQueryOutput; capture?: Capture}

export async function queryPage(provider: CaptureProvider, request: CaptureRequest): Promise<PageQueryAnswer> {
  const provided = await provider(request)
  if (provided === undefined) return {output: {declined: true}}
  const parsed = CaptureSchema.safeParse(provided)
  if (!parsed.success) {
    throw new Error(`page_query: the capture provider returned an invalid capture: ${parsed.error.message}`)
  }
  return {output: {capture: parsed.data}, capture: parsed.data}
}
