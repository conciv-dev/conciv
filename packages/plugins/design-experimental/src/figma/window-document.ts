import type {FigmaNode, FigmaNodesDocument} from './figma-schema.js'

export type WindowNode = Readonly<Record<string, unknown>>

export type WindowFigma = {
  readonly mixed: symbol
  readonly getNodeById: (id: string) => WindowNode | null
  readonly variables?: {readonly getVariableById: (id: string) => WindowNode | null}
}

export const readWindowDocument = (figma: WindowFigma, id: string): FigmaNodesDocument => {
  const NOTHING = 0
  const PERCENT = 'PERCENT'
  const PIXELS = 'PIXELS'
  const WHOLE_IN_PERCENT = 100
  const NUMBERS = [
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'itemSpacing',
    'layoutGrow',
    'cornerRadius',
    'opacity',
    'strokeWeight',
  ]
  const CORNERS = ['topLeftRadius', 'topRightRadius', 'bottomRightRadius', 'bottomLeftRadius']
  const WORDS = [
    'layoutMode',
    'layoutWrap',
    'counterAxisAlignItems',
    'primaryAxisAlignItems',
    'layoutSizingHorizontal',
    'layoutSizingVertical',
    'strokeAlign',
  ]
  const SIDES = ['top', 'right', 'bottom', 'left']

  const at = (node: WindowNode, key: string): unknown => (key in node ? node[key] : undefined)
  const only = (key: string, value: unknown): Readonly<Record<string, unknown>> =>
    value === undefined ? {} : {[key]: value}
  const held = (value: unknown): Readonly<Record<string, unknown>> | null =>
    typeof value === 'object' && value !== null ? (value as Readonly<Record<string, unknown>>) : null
  const word = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)
  const number = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined
  const flag = (value: unknown): boolean | undefined => (typeof value === 'boolean' ? value : undefined)
  const settled = (value: unknown): unknown => (value === figma.mixed ? undefined : value)

  const bounds = (value: unknown): FigmaNode['absoluteBoundingBox'] => {
    const box = held(value)
    if (box === null) return undefined
    const x = number(box.x)
    const y = number(box.y)
    const width = number(box.width)
    const height = number(box.height)
    if (x === undefined || y === undefined || width === undefined || height === undefined) return undefined
    return {x, y, width, height}
  }

  const colour = (value: unknown) => {
    const read = held(value)
    if (read === null) return undefined
    const r = number(read.r)
    const g = number(read.g)
    const b = number(read.b)
    if (r === undefined || g === undefined || b === undefined) return undefined
    const a = number(read.a)
    return a === undefined ? {r, g, b} : {r, g, b, a}
  }

  const paints = (value: unknown): FigmaNode['fills'] => {
    const list = settled(value)
    if (!Array.isArray(list)) return undefined
    return list.flatMap((entry): NonNullable<FigmaNode['fills']> => {
      const paint = held(entry)
      const type = paint === null ? undefined : word(paint.type)
      if (paint === null || type === undefined) return []
      const visible = flag(paint.visible)
      const opacity = number(paint.opacity)
      const fill = colour(paint.color)
      const imageRef = word(paint.imageRef)
      const scaleMode = word(paint.scaleMode)
      return [
        {
          type,
          ...(visible === undefined ? {} : {visible}),
          ...(opacity === undefined ? {} : {opacity}),
          ...(fill === undefined ? {} : {color: fill}),
          ...(imageRef === undefined ? {} : {imageRef}),
          ...(scaleMode === undefined ? {} : {scaleMode}),
        },
      ]
    })
  }

  const casts = (value: unknown): FigmaNode['effects'] => {
    const list = settled(value)
    if (!Array.isArray(list)) return undefined
    return list.flatMap((entry): NonNullable<FigmaNode['effects']> => {
      const effect = held(entry)
      const type = effect === null ? undefined : word(effect.type)
      if (effect === null || type === undefined) return []
      const visible = flag(effect.visible)
      const radius = number(effect.radius)
      const spread = number(effect.spread)
      const painted = colour(effect.color)
      const cast = held(effect.offset)
      const offset = cast === null ? undefined : {x: number(cast.x) ?? NOTHING, y: number(cast.y) ?? NOTHING}
      return [
        {
          type,
          ...(visible === undefined ? {} : {visible}),
          ...(radius === undefined ? {} : {radius}),
          ...(spread === undefined ? {} : {spread}),
          ...(painted === undefined ? {} : {color: painted}),
          ...(offset === undefined ? {} : {offset}),
        },
      ]
    })
  }

  const weights = (value: unknown): FigmaNode['individualStrokeWeights'] => {
    const read = held(settled(value))
    if (read === null) return undefined
    const found: Record<string, number> = {}
    for (const side of SIDES) {
      const px = number(read[side])
      if (px !== undefined) found[side] = px
    }
    return Object.keys(found).length === NOTHING ? undefined : found
  }

  const properties = (value: unknown): FigmaNode['componentProperties'] => {
    const read = held(settled(value))
    if (read === null) return undefined
    const found: Record<string, {value: unknown}> = {}
    for (const [name, property] of Object.entries(read)) {
      const stated = held(property)
      if (stated !== null && stated.value !== undefined) found[name] = {value: stated.value}
    }
    return Object.keys(found).length === NOTHING ? undefined : found
  }

  const unitted = (value: unknown): {value?: number; unit?: string} => {
    const read = held(settled(value))
    return read === null ? {} : {value: number(read.value), unit: word(read.unit)}
  }

  const inPixels = (read: {value?: number; unit?: string}, size: number | undefined): number | undefined => {
    if (read.value === undefined) return undefined
    if (read.unit === PERCENT) return size === undefined ? undefined : (read.value * size) / WHOLE_IN_PERCENT
    return read.unit === undefined || read.unit === PIXELS ? read.value : undefined
  }

  const typography = (node: WindowNode): FigmaNode['style'] => {
    const font = held(settled(at(node, 'fontName')))
    const size = number(settled(at(node, 'fontSize')))
    const weight = number(settled(at(node, 'fontWeight')))
    const height = unitted(at(node, 'lineHeight'))
    const spacing = unitted(at(node, 'letterSpacing'))
    const leading = inPixels(height, size)
    const tracking = inPixels(spacing, size)
    const textCase = word(settled(at(node, 'textCase')))
    const family = font === null ? undefined : word(font.family)
    const style = {
      ...(family === undefined ? {} : {fontFamily: family}),
      ...(size === undefined ? {} : {fontSize: size}),
      ...(weight === undefined ? {} : {fontWeight: weight}),
      ...(leading === undefined ? {} : {lineHeightPx: leading}),
      ...(height.unit === undefined ? {} : {lineHeightUnit: height.unit}),
      ...(tracking === undefined ? {} : {letterSpacing: tracking}),
      ...(textCase === undefined ? {} : {textCase}),
    }
    return Object.keys(style).length === NOTHING ? undefined : style
  }

  const corners = (node: WindowNode): FigmaNode['rectangleCornerRadii'] => {
    const read = CORNERS.flatMap((key) => {
      const px = number(settled(at(node, key)))
      return px === undefined ? [] : [px]
    })
    return read.length === CORNERS.length ? read : undefined
  }

  const edges = (node: WindowNode): FigmaNode['constraints'] => {
    const read = held(at(node, 'constraints'))
    return read === null ? undefined : {horizontal: word(read.horizontal), vertical: word(read.vertical)}
  }

  const aliased = (value: unknown): string | undefined => {
    const alias = held(Array.isArray(value) ? value[NOTHING] : value)
    return alias === null ? undefined : word(alias.id)
  }

  const spelled = (alias: string): string | undefined => {
    const variable = held(figma.variables?.getVariableById(alias))
    return variable === null ? undefined : word(variable.name)
  }

  const variables = (node: WindowNode): FigmaNode['boundVariables'] => {
    const read = held(at(node, 'boundVariables'))
    if (read === null) return undefined
    const bound: Record<string, {id: string; name?: string}> = {}
    for (const [property, value] of Object.entries(read)) {
      const found = aliased(settled(value))
      if (found === undefined) continue
      const name = spelled(found)
      bound[property] = name === undefined ? {id: found} : {id: found, name}
    }
    return Object.keys(bound).length === NOTHING ? undefined : bound
  }

  const picked = (node: WindowNode, keys: readonly string[], read: (value: unknown) => unknown) => {
    const found: Record<string, unknown> = {}
    for (const key of keys) {
      const value = read(settled(at(node, key)))
      if (value !== undefined) found[key] = value
    }
    return found
  }

  const grow = (node: WindowNode): FigmaNode => {
    const listed = at(node, 'children')
    const children = Array.isArray(listed) ? listed : []
    const characters = word(settled(at(node, 'characters')))
    const box = bounds(at(node, 'absoluteBoundingBox'))
    const style = typography(node)
    const fills = paints(at(node, 'fills'))
    const strokes = paints(at(node, 'strokes'))
    const effects = casts(at(node, 'effects'))
    const sides = weights(at(node, 'individualStrokeWeights'))
    const constraints = edges(node)
    const radii = corners(node)
    const boundVariables = variables(node)
    const componentProperties = properties(at(node, 'componentProperties'))
    const visible = flag(at(node, 'visible'))
    const clipsContent = flag(at(node, 'clipsContent'))
    return {
      id: word(node.id) ?? '',
      name: word(node.name) ?? '',
      type: word(node.type) ?? '',
      ...only('visible', visible),
      ...only('clipsContent', clipsContent),
      ...only('absoluteBoundingBox', box),
      ...only('characters', characters),
      ...only('style', style),
      ...only('fills', fills),
      ...only('strokes', strokes),
      ...only('effects', effects),
      ...only('individualStrokeWeights', sides),
      ...picked(node, WORDS, word),
      ...picked(node, NUMBERS, number),
      ...only('rectangleCornerRadii', radii),
      ...only('constraints', constraints),
      ...only('componentProperties', componentProperties),
      ...only('boundVariables', boundVariables),
      children: children.map((child) => grow(child as WindowNode)),
    }
  }

  const node = figma.getNodeById(id)
  return {nodes: {[id]: node === null ? null : {document: grow(node)}}}
}
