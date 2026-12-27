import type {Context} from '@conciv/frontend-plugin-api'
import type {DesignRef} from '../../tools/schemas.js'
import {DesignOverlay, type NodePicture} from '../overlay-rpc.js'

export type PictureTaken = Extract<NodePicture, {readonly pictured: 'held'}>

export type PictureMissing = Exclude<NodePicture, {readonly pictured: 'held'}>

export type PictureAnswer =
  | {readonly answer: 'taken'; readonly read: PictureTaken}
  | {readonly answer: 'none'; readonly read: PictureMissing}
  | {readonly answer: 'failed'; readonly reason: string}

export type PictureHeld =
  | {readonly status: 'idle'; readonly node: null}
  | {readonly status: 'loading'; readonly node: string; readonly name: string | null}
  | {
      readonly status: 'shown'
      readonly node: string
      readonly name: string | null
      readonly url: string
      readonly read: PictureTaken
    }
  | {readonly status: 'none'; readonly node: string; readonly name: string | null; readonly read: PictureMissing}
  | {readonly status: 'failed'; readonly node: string; readonly name: string | null; readonly reason: string}

const UNREADABLE = 'the engine answered something this panel could not read as a picture'

const sayFailure = (error: unknown): string => (error instanceof Error ? error.message : UNREADABLE)

export const releasePicture = (held: PictureHeld): void => {
  if (held.status === 'shown') URL.revokeObjectURL(held.url)
}

export const pictureHeld = (input: {
  readonly answered: PictureAnswer
  readonly node: string
  readonly name: string | null
}): PictureHeld => {
  const {answered, name, node} = input
  if (answered.answer === 'failed') return {status: 'failed', node, name, reason: answered.reason}
  if (answered.answer === 'none') return {status: 'none', node, name, read: answered.read}
  return {status: 'shown', node, name, url: URL.createObjectURL(answered.read.picture), read: answered.read}
}

export const readNodePicture = async (input: {
  readonly ctx: Context
  readonly design: DesignRef
  readonly revision: string
  readonly node: string
  readonly frames: string
  readonly route: string
}): Promise<PictureAnswer> => {
  const {ctx, node} = input
  try {
    const read = await ctx.client.rpc(DesignOverlay).picture({
      route: input.route,
      design: input.design,
      revision: input.revision,
      node: input.frames,
    })
    return read.pictured === 'held' ? {answer: 'taken', read} : {answer: 'none', read}
  } catch (error) {
    ctx.log.error({
      message: 'the design overlay could not read the picture of the design node a reader clicked',
      action: 'design-boxes',
      node,
      error,
    })
    return {answer: 'failed', reason: sayFailure(error)}
  }
}
