import type {Machine} from '../model/machine.js'
import type {AssetFacts, EdgeFacts, FindingFacts} from '../model/row.js'

export type KeptPicture = Pick<
  AssetFacts,
  'role' | 'digest' | 'picturedNode' | 'width' | 'height' | 'bytes' | 'reclaimed' | 'at'
>

export type PairedToPage = Pick<EdgeFacts, 'kind' | 'leftKey' | 'rightKey'>

export type CutNothing = Pick<FindingFacts, 'designKey' | 'pictured'>

export type PictureAsked = {
  readonly node: string
  readonly region: string
  readonly assets: readonly KeptPicture[]
  readonly edges: readonly PairedToPage[]
  readonly findings: readonly CutNothing[]
  readonly frameWidth: number | null
}

export type PictureScale =
  | {readonly read: 'scale'; readonly scale: number}
  | {readonly read: 'unread'; readonly reason: string}

export type PictureTaken = {
  readonly node: string
  readonly pageKey: string
  readonly region: string
  readonly digest: string
  readonly width: number
  readonly height: number
  readonly bytes: number
  readonly at: number
  readonly scale: PictureScale
}

export type PictureChosen =
  | ({readonly pictured: 'held'} & PictureTaken)
  | {readonly pictured: 'unpaired'; readonly node: string; readonly reason: string}
  | {readonly pictured: 'unchecked'; readonly node: string; readonly pageKey: string; readonly reason: string}
  | {readonly pictured: 'refused'; readonly node: string; readonly pageKey: string; readonly reason: string}
  | {
      readonly pictured: 'reclaimed'
      readonly node: string
      readonly pageKey: string
      readonly reason: string
      readonly at: number
    }

const DESIGN_ROLE = 'design'

const PAIRED_TO_THE_PAGE = 'fom-dom'

const CUT_NOTHING = 'unread'

const NO_FRAME =
  'the store holds no stated width for this design frame, so the scale its picture was taken at is not a ratio of two facts it holds'

const NO_REGION_PICTURE =
  'the run kept no picture of the whole frame beside this crop, so there is nothing to divide the frame width into for a scale'

const sayUnpaired = (node: string): string =>
  `no fom-dom row of this revision names ${node}, so the page built no element this design node was paired to and no crop of it was ever cut`

const sayUnchecked = (input: {readonly node: string; readonly pageKey: string}): string =>
  `this revision kept no design picture of ${input.node}, the design node this box stands for, and reports none it could not cut, so the check has not scored it and no picture of it was ever made; the page element it is paired to is ${input.pageKey}`

const sayRefused = (input: {readonly node: string; readonly pageKey: string}): string =>
  `the check scored ${input.node} this revision, against the page element ${input.pageKey}, and cut no picture of the design side of it, so one was asked for and the design the run read could not produce it; the reason it gave was not kept beside the row`

const sayReclaimed = (input: {readonly node: string; readonly at: number}): string =>
  `a design picture of ${input.node} was cut and the sweep reclaimed its bytes at ${String(input.at)}, so the row names a picture the store no longer holds`

const readScale = (input: {readonly frameWidth: number | null; readonly regionWidth: number | null}): PictureScale => {
  if (input.frameWidth === null) return {read: 'unread', reason: NO_FRAME}
  if (input.regionWidth === null) return {read: 'unread', reason: NO_REGION_PICTURE}
  return {read: 'scale', scale: input.regionWidth / input.frameWidth}
}

export const overlayPicture: Machine<PictureAsked, PictureChosen> = (input) => {
  const {node, region} = input
  const paired = input.edges.find((edge) => edge.kind === PAIRED_TO_THE_PAGE && edge.leftKey === node)
  if (paired?.rightKey === undefined || paired.rightKey === null)
    return {pictured: 'unpaired', node, reason: sayUnpaired(node)}
  const pageKey = paired.rightKey
  const design = input.assets.filter((asset) => asset.role === DESIGN_ROLE)
  const held = design.find((asset) => asset.picturedNode === node)
  if (held === undefined) {
    const asked = input.findings.some((finding) => finding.designKey === node && finding.pictured === CUT_NOTHING)
    return asked
      ? {pictured: 'refused', node, pageKey, reason: sayRefused({node, pageKey})}
      : {pictured: 'unchecked', node, pageKey, reason: sayUnchecked({node, pageKey})}
  }
  if (held.reclaimed !== null)
    return {
      pictured: 'reclaimed',
      node,
      pageKey,
      at: held.reclaimed,
      reason: sayReclaimed({node, at: held.reclaimed}),
    }
  const regionWidth = design.find((asset) => asset.picturedNode === null)?.width ?? null
  return {
    pictured: 'held',
    node,
    pageKey,
    region,
    digest: held.digest,
    width: held.width,
    height: held.height,
    bytes: held.bytes,
    at: held.at,
    scale: readScale({frameWidth: input.frameWidth, regionWidth}),
  }
}
