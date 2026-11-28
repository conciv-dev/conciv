export * as LookMachine from './look-machine.js'
import type {Design, DesignNode, Sides} from '../model/design.js'
import {walkTree} from '../model/tree-machine.js'
import {laidLine, lineKind, type LineKind} from '../read/document-machine.js'

export type Stop = {readonly color: string; readonly opacity: number}

export type FillKind = 'solid' | 'gradient' | 'image' | 'image-stack' | 'none'

export type Look = {
  readonly node: string
  readonly type: string
  readonly name: string
  readonly within: string | null
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly fillKind: FillKind
  readonly fill: string | null
  readonly fillOpacity: number | null
  readonly stroke: string | null
  readonly strokeWeight: number | null
  readonly strokeAlign: string | null
  readonly strokeSides: Sides | null
  readonly radius: number | null
  readonly fontFamily: string | null
  readonly fontWeight: number | null
  readonly fontSize: number | null
  readonly lineHeight: number | null
  readonly line: LineKind
  readonly opacity: number | null
  readonly image: boolean
  readonly asset: string | null
  readonly tokenFill: string | null
  readonly tokenStroke: string | null
  readonly tokenRadius: string | null
  readonly tokenFont: string | null
  readonly gradient: {readonly from: Stop; readonly to: Stop} | null
  readonly effects: NonNullable<NonNullable<DesignNode['figma']>['fields']['effects']>
}

type Fields = NonNullable<DesignNode['figma']>['fields']

export function readLooks(design: Design): Look[] {
  return walkTree(design.root).flatMap(({node, parent}) => {
    const facts = node.figma
    if (facts === undefined) return []
    const image = node.kind.type === 'image' || facts.fields.image === true
    const look: Look = {
      node: node.id,
      type: facts.type,
      name: facts.name,
      within: parent?.id ?? null,
      ...facts.box,
      ...paintLook(facts.fields, image && node.children.length === 0, design.scale),
      ...fontLook(facts.fields, design.scale),
      opacity: facts.fields.opacity ?? null,
      image,
      asset: facts.fields.asset ?? null,
      ...tokenLook(facts.fields),
      effects: facts.fields.effects ?? [],
    }
    return [look]
  })
}

function paintLook(fields: Fields, image: boolean, scale: number) {
  const fill = (fields.fills ?? []).at(-1)
  const stroke = (fields.strokes ?? []).findLast((paint) => paint.type === 'solid')
  const radius = Array.isArray(fields.radius) ? fields.radius[0] : fields.radius
  const first = fill?.stops?.[0]
  const last = fill?.stops?.at(-1)
  return {
    fillKind: readFillKind(image, fields.assetLayers !== undefined, fill?.type),
    fill: fill?.color ?? first?.color ?? null,
    fillOpacity: fill?.opacity ?? null,
    ...strokeLook(fields, stroke === undefined ? null : (stroke.color ?? null), scale),
    radius: radius === undefined ? null : radius * scale,
    gradient:
      first === undefined || last === undefined
        ? null
        : {from: {color: first.color, opacity: first.opacity}, to: {color: last.color, opacity: last.opacity}},
  }
}

function strokeLook(fields: Fields, stroke: string | null, scale: number) {
  const sides = fields.individualStrokeWeights
  if (stroke === null) return {stroke: null, strokeWeight: null, strokeAlign: null, strokeSides: null}
  return {
    stroke,
    strokeWeight: (fields.strokeWeight ?? 1) * scale,
    strokeAlign: fields.strokeAlign?.toLowerCase() ?? null,
    strokeSides:
      sides === undefined
        ? null
        : {top: sides.top * scale, right: sides.right * scale, bottom: sides.bottom * scale, left: sides.left * scale},
  }
}

function fontLook(fields: Fields, scale: number) {
  const font = fields.font
  const line = lineKind(font)
  const height = font?.lineHeight?.value === undefined ? null : font.lineHeight.value * scale
  return {
    fontFamily: font?.family ?? null,
    fontWeight: font?.weight ?? null,
    fontSize: font?.size === undefined ? null : font.size * scale,
    lineHeight: height === null ? null : laidLine(line, height),
    line,
  }
}

function tokenLook(fields: Fields) {
  const tokens = fields.tokens ?? {}
  return {
    tokenFill: tokens.fill ?? null,
    tokenStroke: tokens.stroke ?? null,
    tokenRadius: tokens.radius ?? null,
    tokenFont: tokens.font ?? null,
  }
}

function readFillKind(image: boolean, stack: boolean, type: string | undefined): FillKind {
  if (image) return 'image'
  if (stack) return 'image-stack'
  if (type === 'solid') return 'solid'
  if (type !== undefined && type.endsWith('gradient')) return 'gradient'
  return 'none'
}
