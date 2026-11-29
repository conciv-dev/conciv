export * as FigmaFactsMachine from './facts-machine.js'
import type {Effect, Facts, FigmaFacts, Fill, Font, Layer, Stop, Tokens} from '../model/design.js'
import type {FigmaColor, FigmaEffect, FigmaNode, FigmaPaint} from './figma-schema.js'

export type Origin = {readonly x: number; readonly y: number; readonly scale: number}

export type Marks = {readonly image: boolean; readonly crop: boolean; readonly stack: boolean}

export const FLOWS = ['HORIZONTAL', 'VERTICAL', 'GRID']

const REGULAR_WEIGHT = 400
const PERCENT = 100

const EFFECT_TYPES: Readonly<Record<string, Effect['type']>> = {
  DROP_SHADOW: 'drop-shadow',
  INNER_SHADOW: 'inner-shadow',
  LAYER_BLUR: 'layer-blur',
  BACKGROUND_BLUR: 'background-blur',
}

const TOKEN_FIELDS: Readonly<Record<keyof Tokens, readonly string[]>> = {
  fill: ['fills'],
  stroke: ['strokes'],
  radius: ['cornerRadius', 'topLeftRadius', 'topRightRadius', 'bottomLeftRadius', 'bottomRightRadius'],
  font: ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing'],
  gap: ['itemSpacing', 'counterAxisSpacing'],
  padding: ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'],
}

export function hex(channels: readonly number[]): string {
  return `#${channels.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`
}

export function colorHex(color: FigmaColor): string {
  return hex([color.r, color.g, color.b].map((channel) => channel * 255))
}

export function flowing(node: FigmaNode): boolean {
  return FLOWS.includes(node.layoutMode ?? '')
}

export function readFacts(input: {node: FigmaNode; origin: Origin; marks: Marks}): FigmaFacts {
  const {node, origin, marks} = input
  const bounds = node.absoluteBoundingBox ?? {x: origin.x, y: origin.y, width: 0, height: 0}
  const mode = flowing(node) ? (node.layoutMode ?? null) : null
  const split = splitFills(node, marks.stack)
  const fields: Facts = {
    ...paintFields(node, split.fills),
    ...(node.type === 'TEXT' ? {text: node.characters ?? '', font: readFont(node)} : {}),
    ...(mode === null ? {} : {layout: readLayout(node)}),
    ...readSizing(node),
    ...readPlacement(node),
    ...readEffects(node),
    ...(marks.image ? {image: true} : {}),
    ...(marks.crop ? {crop: true} : {}),
    ...(split.stack.length === 0 ? {} : {stack: split.stack}),
    ...readTokens(node),
    ...(node.componentProperties === undefined ? {} : {componentProperties: node.componentProperties}),
  }
  return {
    type: node.type,
    name: node.name,
    absolute: node.layoutPositioning === 'ABSOLUTE',
    mode,
    box: {
      x: (bounds.x - origin.x) * origin.scale,
      y: (bounds.y - origin.y) * origin.scale,
      w: bounds.width * origin.scale,
      h: bounds.height * origin.scale,
    },
    fields,
  }
}

function visiblePaints(list: readonly FigmaPaint[] | undefined): FigmaPaint[] {
  return (list ?? []).filter((paint) => paint.visible !== false)
}

function splitFills(node: FigmaNode, stack: boolean): {fills: Fill[]; stack: Layer[]} {
  const visible = visiblePaints(node.fills)
  const bottom = stack ? visible.findIndex((paint) => paint.type === 'IMAGE') : -1
  if (bottom < 0) return {fills: readPaints(visible), stack: []}
  return {fills: readPaints(visible.slice(0, bottom)), stack: visible.slice(bottom).flatMap(readLayer)}
}

function paintFields(node: FigmaNode, fills: Fill[]): Facts {
  const strokes = readPaints(visiblePaints(node.strokes))
  const radius = node.rectangleCornerRadii ?? node.cornerRadius
  return {
    ...(fills.length === 0 ? {} : {fills}),
    ...(strokes.length === 0
      ? {}
      : {
          strokes,
          strokeWeight: node.strokeWeight ?? 1,
          ...(node.strokeAlign === undefined ? {} : {strokeAlign: node.strokeAlign}),
          ...(node.individualStrokeWeights === undefined
            ? {}
            : {individualStrokeWeights: node.individualStrokeWeights}),
        }),
    ...(radius === undefined || radius === 0 ? {} : {radius}),
  }
}

function readPlacement(node: FigmaNode): Facts {
  return {
    ...(node.layoutAlign === undefined || node.layoutAlign === 'INHERIT' ? {} : {layoutAlign: node.layoutAlign}),
    ...(node.constraints === undefined ? {} : {constraints: node.constraints}),
    ...(node.clipsContent === true ? {clips: true} : {}),
    ...(node.layoutGrow === undefined || node.layoutGrow === 0 ? {} : {grow: node.layoutGrow}),
    ...(node.rotation === undefined || node.rotation === 0 ? {} : {rotation: node.rotation}),
    ...(node.opacity === undefined || node.opacity === 1 ? {} : {opacity: node.opacity}),
  }
}

function readPaints(list: readonly FigmaPaint[]): Fill[] {
  return list.flatMap((paint): Fill[] => {
    if (paint.type === 'IMAGE') return []
    if (paint.type === 'SOLID' && paint.color !== undefined)
      return [{type: 'solid', color: colorHex(paint.color), opacity: paint.opacity ?? paint.color.a ?? 1}]
    if (paint.gradientStops === undefined) return [{type: paint.type.toLowerCase()}]
    return [{type: gradientType(paint), stops: readStops(paint.gradientStops)}]
  })
}

function readLayer(paint: FigmaPaint): Layer[] {
  const base = {blend: paint.blendMode ?? 'NORMAL', opacity: paint.opacity ?? 1}
  if (paint.type === 'IMAGE') {
    if (paint.imageRef === undefined) return []
    return [
      {
        type: 'image',
        ...base,
        ref: paint.imageRef,
        scale: paint.scaleMode ?? 'FILL',
        ...(paint.scalingFactor === undefined ? {} : {scalingFactor: paint.scalingFactor}),
        ...(paint.filters === undefined ? {} : {filters: paint.filters}),
      },
    ]
  }
  if (paint.type === 'SOLID' && paint.color !== undefined)
    return [{type: 'solid', ...base, color: colorHex(paint.color), opacity: paint.opacity ?? paint.color.a ?? 1}]
  if (paint.gradientStops === undefined) return []
  return [
    {
      type: gradientType(paint),
      ...base,
      stops: readStops(paint.gradientStops),
      ...(paint.gradientHandlePositions === undefined ? {} : {handles: paint.gradientHandlePositions}),
    },
  ]
}

function gradientType(paint: FigmaPaint): string {
  return `${paint.type.replace('GRADIENT_', '').toLowerCase()}-gradient`
}

function readStops(stops: NonNullable<FigmaPaint['gradientStops']>): Stop[] {
  return stops.map((stop) => ({
    color: colorHex(stop.color),
    opacity: stop.color.a ?? 1,
    at: Math.round(stop.position * PERCENT),
  }))
}

function readEffects(node: FigmaNode): Facts {
  const effects = (node.effects ?? []).flatMap((effect): Effect[] => {
    const type = EFFECT_TYPES[effect.type]
    return effect.visible === false || type === undefined ? [] : [readEffect(effect, type)]
  })
  return effects.length === 0 ? {} : {effects}
}

function readEffect(effect: FigmaEffect, type: Effect['type']): Effect {
  const blur = effect.radius ?? 0
  if (type === 'layer-blur' || type === 'background-blur') return {type, blur}
  const color = effect.color ?? {r: 0, g: 0, b: 0}
  return {
    type,
    color: colorHex(color),
    opacity: color.a ?? 1,
    x: effect.offset?.x ?? 0,
    y: effect.offset?.y ?? 0,
    blur,
    spread: effect.spread ?? 0,
  }
}

function readTokens(node: FigmaNode): Facts {
  const bound = node.boundVariables ?? {}
  const found = Object.entries(TOKEN_FIELDS).flatMap(([field, keys]) => {
    const alias = keys.flatMap((key) => [bound[key] ?? []].flat())[0]
    return alias === undefined ? [] : [[field, alias.id] as const]
  })
  return found.length === 0 ? {} : {tokens: Object.fromEntries(found)}
}

function readFont(node: FigmaNode): Font {
  const style = node.style ?? {}
  return {
    family: style.fontFamily,
    size: style.fontSize,
    weight: style.fontWeight ?? REGULAR_WEIGHT,
    ...(style.fontStyle === undefined ? {} : {style: style.fontStyle}),
    ...(style.lineHeightPx === undefined
      ? {}
      : {lineHeight: {unit: style.lineHeightUnit ?? 'PIXELS', value: style.lineHeightPx}}),
    ...(style.leadingTrim === undefined || style.leadingTrim === 'NONE' ? {} : {trim: style.leadingTrim}),
    ...(style.letterSpacing === undefined || style.letterSpacing === 0
      ? {}
      : {letterSpacing: {unit: 'PIXELS', value: style.letterSpacing}}),
    ...(style.textAlignHorizontal === undefined ? {} : {align: style.textAlignHorizontal}),
    ...(style.textCase === undefined ? {} : {case: style.textCase}),
    ...(style.textDecoration === undefined ? {} : {decoration: style.textDecoration}),
  }
}

function readLayout(node: FigmaNode): NonNullable<Facts['layout']> {
  return {
    mode: node.layoutMode ?? 'NONE',
    gap: node.itemSpacing ?? 0,
    pad: [node.paddingTop ?? 0, node.paddingRight ?? 0, node.paddingBottom ?? 0, node.paddingLeft ?? 0],
    wrap: node.layoutWrap ?? 'NO_WRAP',
    primaryAlign: node.primaryAxisAlignItems ?? 'MIN',
    counterAlign: node.counterAxisAlignItems ?? 'MIN',
    ...(node.primaryAxisSizingMode === undefined ? {} : {primarySizing: node.primaryAxisSizingMode}),
    ...(node.counterAxisSizingMode === undefined ? {} : {counterSizing: node.counterAxisSizingMode}),
  }
}

function readSizing(node: FigmaNode): Facts {
  const {layoutSizingHorizontal: h, layoutSizingVertical: v} = node
  return {
    ...(h === undefined && v === undefined ? {} : {sizing: {h, v}}),
    ...(node.minWidth === undefined && node.maxWidth === undefined
      ? {}
      : {limits: {minW: node.minWidth ?? null, maxW: node.maxWidth ?? null}}),
  }
}
