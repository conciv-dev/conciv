import type {FigmaNode, FigmaNodesDocument} from './figma-schema.js'

export type WindowNode = Readonly<Record<string, unknown>>

export type WindowFigma = {
  readonly mixed: symbol
  readonly getNodeById: (id: string) => WindowNode | null
  readonly getStyleById?: (id: string) => WindowNode | null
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
    'strokeWeight',
    'opacity',
  ]
  const STYLE_SLOTS = [
    ['fillStyleId', 'fill'],
    ['strokeStyleId', 'stroke'],
    ['effectStyleId', 'effect'],
    ['textStyleId', 'text'],
    ['gridStyleId', 'grid'],
  ]
  const SIDES = ['top', 'right', 'bottom', 'left']
  const CORNERS = ['topLeftRadius', 'topRightRadius', 'bottomRightRadius', 'bottomLeftRadius']
  const WORDS = [
    'strokeAlign',
    'layoutMode',
    'layoutWrap',
    'counterAxisAlignItems',
    'primaryAxisAlignItems',
    'layoutSizingHorizontal',
    'layoutSizingVertical',
  ]

  const stating = (node: WindowNode, key: string): unknown => (key in node ? node[key] : undefined)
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

  const inked = (node: WindowNode): Partial<FigmaNode> => {
    if (!('absoluteRenderBounds' in node)) return {}
    const stated = stating(node, 'absoluteRenderBounds')
    if (stated === null) return {absoluteRenderBounds: null}
    const box = bounds(stated)
    return box === undefined ? {} : {absoluteRenderBounds: box}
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
    const font = held(settled(stating(node, 'fontName')))
    const size = number(settled(stating(node, 'fontSize')))
    const weight = number(settled(stating(node, 'fontWeight')))
    const height = unitted(stating(node, 'lineHeight'))
    const spacing = unitted(stating(node, 'letterSpacing'))
    const leading = inPixels(height, size)
    const tracking = inPixels(spacing, size)
    const textCase = word(settled(stating(node, 'textCase')))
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
      const px = number(settled(stating(node, key)))
      return px === undefined ? [] : [px]
    })
    return read.length === CORNERS.length ? read : undefined
  }

  const edges = (node: WindowNode): FigmaNode['constraints'] => {
    const read = held(stating(node, 'constraints'))
    return read === null ? undefined : {horizontal: word(read.horizontal), vertical: word(read.vertical)}
  }

  const aliased = (value: unknown): string | undefined => {
    const alias = held(Array.isArray(value) ? value[NOTHING] : value)
    return alias === null ? undefined : word(alias.id)
  }

  const ALIAS = 'VARIABLE_ALIAS'
  const HOPS = 8

  const aliasedTo = (variable: Readonly<Record<string, unknown>>): string | undefined => {
    const modes = held(variable.valuesByMode)
    if (modes === null) return undefined
    for (const value of Object.values(modes)) {
      const next = held(value)
      if (next !== null && word(next.type) === ALIAS) return word(next.id)
    }
    return undefined
  }

  const spelled = (alias: string): string | undefined => {
    let at: string | undefined = alias
    let name: string | undefined = undefined
    for (let hop = NOTHING; hop < HOPS && at !== undefined; hop += 1) {
      const variable = held(figma.variables?.getVariableById(at))
      if (variable === null) break
      const spoken = word(variable.name)
      if (spoken !== undefined && name === undefined) name = spoken
      at = aliasedTo(variable)
    }
    return name
  }

  const styled = (node: WindowNode): FigmaNode['styles'] => {
    const named: Record<string, string> = {}
    for (const [key, slot] of STYLE_SLOTS) {
      const styleId = word(settled(stating(node, key ?? '')))
      if (styleId === undefined || styleId === '') continue
      const style = held(figma.getStyleById?.(styleId))
      const name = style === null ? undefined : word(style.name)
      named[slot ?? ''] = name === undefined ? styleId : name
    }
    return Object.keys(named).length === NOTHING ? undefined : named
  }

  const cast = (offset: unknown): {x: number; y: number} | undefined => {
    const at = held(offset)
    if (at === null) return undefined
    const x = number(at.x)
    const y = number(at.y)
    return x === undefined || y === undefined ? undefined : {x, y}
  }

  const shadow = (entry: unknown): NonNullable<FigmaNode['effects']> => {
    const effect = held(entry)
    const type = effect === null ? undefined : word(effect.type)
    if (effect === null || type === undefined) return []
    const visible = flag(effect.visible)
    const radius = number(effect.radius)
    const spread = number(effect.spread)
    const tint = colour(effect.color)
    const offset = cast(effect.offset)
    return [
      {
        type,
        ...(visible === undefined ? {} : {visible}),
        ...(radius === undefined ? {} : {radius}),
        ...(spread === undefined ? {} : {spread}),
        ...(tint === undefined ? {} : {color: tint}),
        ...(offset === undefined ? {} : {offset}),
      },
    ]
  }

  const effects = (value: unknown): FigmaNode['effects'] => {
    const list = settled(value)
    return Array.isArray(list) ? list.flatMap(shadow) : undefined
  }

  const strokeSides = (node: WindowNode): FigmaNode['individualStrokeWeights'] => {
    const read: Record<string, number> = {}
    for (const side of SIDES) {
      const px = number(
        settled(stating(node, `stroke${(side ?? '').charAt(NOTHING).toUpperCase()}${(side ?? '').slice(1)}Weight`)),
      )
      if (px !== undefined) read[side ?? ''] = px
    }
    return Object.keys(read).length === SIDES.length ? read : undefined
  }

  const variables = (node: WindowNode): FigmaNode['boundVariables'] => {
    const read = held(stating(node, 'boundVariables'))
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

  const properties = (value: unknown): FigmaNode['componentProperties'] => {
    const read = held(settled(value))
    if (read === null) return undefined
    const stated: Record<string, {value: unknown}> = {}
    for (const [name, property] of Object.entries(read)) {
      const one = held(property)
      if (one !== null && one.value !== undefined) stated[name] = {value: one.value}
    }
    return Object.keys(stated).length === NOTHING ? undefined : stated
  }

  const picked = (node: WindowNode, keys: readonly string[], read: (value: unknown) => unknown) => {
    const found: Record<string, unknown> = {}
    for (const key of keys) {
      const value = read(settled(stating(node, key)))
      if (value !== undefined) found[key] = value
    }
    return found
  }

  const painted = (node: WindowNode): Partial<FigmaNode> => {
    const fills = paints(stating(node, 'fills'))
    const strokes = paints(stating(node, 'strokes'))
    const shadows = effects(stating(node, 'effects'))
    const sides = strokeSides(node)
    const styles = styled(node)
    return {
      ...(fills === undefined ? {} : {fills}),
      ...(strokes === undefined ? {} : {strokes}),
      ...(shadows === undefined ? {} : {effects: shadows}),
      ...(sides === undefined ? {} : {individualStrokeWeights: sides}),
      ...(styles === undefined ? {} : {styles}),
    }
  }

  const shaped = (node: WindowNode): Partial<FigmaNode> => {
    const box = bounds(stating(node, 'absoluteBoundingBox'))
    const constraints = edges(node)
    const radii = corners(node)
    const boundVariables = variables(node)
    const componentProperties = properties(stating(node, 'componentProperties'))
    const clipsContent = flag(stating(node, 'clipsContent'))
    const visible = flag(stating(node, 'visible'))
    return {
      ...(visible === undefined ? {} : {visible}),
      ...(box === undefined ? {} : {absoluteBoundingBox: box}),
      ...inked(node),
      ...(clipsContent === undefined ? {} : {clipsContent}),
      ...(radii === undefined ? {} : {rectangleCornerRadii: radii}),
      ...(constraints === undefined ? {} : {constraints}),
      ...(componentProperties === undefined ? {} : {componentProperties}),
      ...(boundVariables === undefined ? {} : {boundVariables}),
    }
  }

  const written = (node: WindowNode): Partial<FigmaNode> => {
    const characters = word(settled(stating(node, 'characters')))
    const style = typography(node)
    return {
      ...(characters === undefined ? {} : {characters}),
      ...(style === undefined ? {} : {style}),
    }
  }

  const grow = (node: WindowNode): FigmaNode => {
    const listed = stating(node, 'children')
    const children = Array.isArray(listed) ? listed : []
    return {
      id: word(node.id) ?? '',
      name: word(node.name) ?? '',
      type: word(node.type) ?? '',
      ...written(node),
      ...painted(node),
      ...shaped(node),
      ...picked(node, WORDS, word),
      ...picked(node, NUMBERS, number),
      children: children.map((child) => grow(child as WindowNode)),
    }
  }

  const node = figma.getNodeById(id)
  return {nodes: {[id]: node === null ? null : {document: grow(node)}}}
}
