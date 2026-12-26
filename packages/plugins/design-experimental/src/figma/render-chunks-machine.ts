import type {Machine} from '../model/machine.js'

const NONE = 0

const AN_ID_IS_SENT_WITH_A_SEPARATOR_BEFORE_IT = 1

export type RenderChunking = {
  readonly ids: readonly string[]
  readonly bytes: number
  readonly count: number
}

export type RenderChunks = readonly (readonly string[])[]

export const sentBytes = (id: string): number =>
  encodeURIComponent(id).length + AN_ID_IS_SENT_WITH_A_SEPARATOR_BEFORE_IT

export const chunkRenderIds: Machine<RenderChunking, RenderChunks> = (input) => {
  const chunks: string[][] = []
  let held: string[] = []
  let bytes = NONE
  for (const id of input.ids) {
    const cost = sentBytes(id)
    if (held.length > NONE && (held.length >= input.count || bytes + cost > input.bytes)) {
      chunks.push(held)
      held = []
      bytes = NONE
    }
    held.push(id)
    bytes += cost
  }
  if (held.length > NONE) chunks.push(held)
  return chunks
}
