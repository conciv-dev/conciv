export * as StylesMachine from './styles-machine.js'
import {ColorMachine} from '../geometry/color-machine.js'
import type {LiveBorder, LiveStyles, Shadow, Side} from '../model/live.js'
import {CascadeMachine} from './cascade-machine.js'
import type {RawElement, RawLine, RawLines, RawPicture, RawPseudo} from './raw.js'

type StrokeLine = Omit<LiveBorder, 'sides'>

const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left']
const HIDDEN_LINES = ['none', 'hidden']
const UNDRAWN_CONTENT = ['none', 'normal']
const STATIC = 'static'
const ABSOLUTE = 'absolute'
const ZERO_PX = '0px'
const NONE = 'none'
const INSET = 'inset'
const SOLID = 'solid'
const BLUR_CALL = 'blur('
const LINEAR_GRADIENT = 'linear-gradient('
const URL_TOKEN = 'url('
const INLINE_SVG = 'inline svg'
const RGB_TOKEN = 'rgb'
const HEX_TOKEN = '#'
const TOKEN_ENDS = [' ', ',', ')']
const NO_LINE: StrokeLine = {side: 'top', width: 0, style: 'none', color: '#000000'}

export function liveStyles(input: {element: RawElement; plan: CascadeMachine.Plan}): LiveStyles {
  const {element, plan} = input
  const style = element.style
  const lineHeight = Number.parseFloat(style.lineHeight)
  return {
    background: ColorMachine.liveHex(style.backgroundColor),
    color: ColorMachine.liveHex(element.placeholderColor ?? style.color),
    fontSize: Number.parseFloat(style.fontSize) || 0,
    lineHeight: Number.isFinite(lineHeight) ? lineHeight : null,
    fontWeight: Number(style.fontWeight) || 0,
    fontFamily: style.fontFamily,
    textAlign: style.textAlign,
    radius: Number.parseFloat(style.borderTopLeftRadius) || 0,
    position: style.position,
    display: style.display,
    flexDirection: style.flexDirection,
    overflowX: style.overflowX,
    sizing: {
      width: CascadeMachine.sizing(plan, element, 'width'),
      height: CascadeMachine.sizing(plan, element, 'height'),
    },
    border: border(style, style.position === STATIC ? [] : element.pseudos.filter(covers)),
    gradient: gradientStops(style.backgroundImage),
    shadows: [...shadows(style.boxShadow), ...shadows(style.textShadow)],
    blur: {layer: blur(style.filter), background: blur(style.backdropFilter)},
    opacity: Number(style.opacity),
    image: imageSource(style.backgroundImage, element.picture),
    media: CascadeMachine.media(plan, element),
  }
}

export function columns(display: string, template: string): number | null {
  if (!display.includes('grid') || template === NONE) return null
  return template.split(' ').reduce(
    (state, token) => {
      if (state.named || token.startsWith('[')) return {...state, named: !token.endsWith(']')}
      return token === '' ? state : {...state, count: state.count + 1}
    },
    {count: 0, named: false},
  ).count
}

function border(style: RawLines, pseudos: readonly RawPseudo[]): LiveBorder {
  const lines = [style, ...pseudos].flatMap(strokeLines)
  const widest = lines.reduce<StrokeLine | undefined>(
    (top, line) => (top === undefined || line.width > top.width ? line : top),
    undefined,
  )
  const sides = SIDES.flatMap((side) => {
    const width = Math.max(0, ...lines.filter((line) => line.side === side).map((line) => line.width))
    return width > 0 ? [{side, width}] : []
  })
  return {...(widest ?? sideBorders(style)[0] ?? NO_LINE), sides}
}

function sideBorders(style: RawLines): StrokeLine[] {
  return SIDES.map((side) => ({side, ...readLine(style[side])}))
}

function strokeLines(style: RawLines): StrokeLine[] {
  return [...sideBorders(style).filter(shows), ...outlineLines(style), ...shadowLines(style.boxShadow)]
}

function covers(pseudo: RawPseudo): boolean {
  return (
    !UNDRAWN_CONTENT.includes(pseudo.content) &&
    pseudo.position === ABSOLUTE &&
    pseudo.insets.every((inset) => inset === ZERO_PX)
  )
}

function outlineLines(style: RawLines): StrokeLine[] {
  const outline = readLine(style.outline)
  return shows(outline) ? SIDES.map((side) => ({...outline, side})) : []
}

function readLine(line: RawLine): Omit<StrokeLine, 'side'> {
  return {width: Number.parseFloat(line.width) || 0, style: line.style, color: ColorMachine.liveHex(line.color)}
}

function shows(line: {width: number; style: string}): boolean {
  return line.width > 0 && !HIDDEN_LINES.includes(line.style)
}

type ShadowTokens = {inset: boolean; x: number; y: number; blur: number; spread: number; color: string | undefined}

function shadowTokens(shadow: string): ShadowTokens {
  const tokens = splitTop(shadow, ' ')
  const [x = 0, y = 0, blurred = 0, spread = 0] = tokens.filter(CascadeMachine.pxLength).map(Number.parseFloat)
  const color = tokens.find((token) => token !== INSET && !CascadeMachine.pxLength(token))
  return {inset: tokens.includes(INSET), x, y, blur: blurred, spread, color}
}

function shadows(value: string): Shadow[] {
  if (value === '' || value === NONE) return []
  return splitTop(value, ',').map((shadow) => {
    const {color, ...rest} = shadowTokens(shadow)
    return {...rest, color: ColorMachine.liveHex(color ?? '')}
  })
}

function shadowLines(value: string): StrokeLine[] {
  if (value === '' || value === NONE) return []
  return splitTop(value, ',').flatMap((shadow) => {
    const {inset, x, y, blur: blurred, spread, color} = shadowTokens(shadow)
    if (blurred > 0 || color === undefined) return []
    const inward = inset ? 1 : -1
    const widths: Record<Side, number> = {
      top: spread + Math.max(0, inward * y),
      right: spread + Math.max(0, -inward * x),
      bottom: spread + Math.max(0, -inward * y),
      left: spread + Math.max(0, inward * x),
    }
    return SIDES.filter((side) => widths[side] > 0).map((side) => ({
      side,
      width: widths[side],
      style: SOLID,
      color: ColorMachine.liveHex(color),
    }))
  })
}

function blur(value: string): number {
  const call = splitTop(value, ' ').find((token) => token.startsWith(BLUR_CALL))
  return call === undefined ? 0 : Number.parseFloat(call.slice(BLUR_CALL.length)) || 0
}

export function splitTop(value: string, separator: ',' | ' '): string[] {
  const parts = [...value].reduce<{parts: string[]; current: string; depth: number}>(
    (state, character) => {
      const depth = state.depth + (character === '(' ? 1 : 0) - (character === ')' ? 1 : 0)
      const splits = separator === ',' ? character === ',' : /\s/.test(character)
      if (splits && state.depth === 0) return {...state, parts: [...state.parts, state.current], current: ''}
      return {parts: state.parts, current: state.current + character, depth}
    },
    {parts: [], current: '', depth: 0},
  )
  return [...parts.parts, parts.current].map((part) => part.trim()).filter((part) => part !== '')
}

function gradientStops(image: string): {from: string; to: string} | null {
  const start = image.indexOf(LINEAR_GRADIENT)
  if (start < 0) return null
  const colors = colorTokens(enclosedBody(image.slice(start + LINEAR_GRADIENT.length)))
  const from = colors[0]
  const to = colors.at(-1)
  if (from === undefined || to === undefined || colors.length < 2) return null
  return {from: ColorMachine.liveHex(from), to: ColorMachine.liveHex(to)}
}

function enclosedBody(text: string): string {
  const closing = [...text].reduce<{depth: number; at: number}>(
    (state, character, index) => {
      if (state.at >= 0) return state
      const depth = state.depth + (character === '(' ? 1 : 0) - (character === ')' ? 1 : 0)
      return {depth, at: depth === 0 ? index : -1}
    },
    {depth: 1, at: -1},
  )
  return closing.at < 0 ? text : text.slice(0, closing.at)
}

function colorTokens(text: string): string[] {
  const starts = [text.indexOf(RGB_TOKEN), text.indexOf(HEX_TOKEN)].filter((at) => at >= 0)
  if (starts.length === 0) return []
  const at = Math.min(...starts)
  const end = text.startsWith(HEX_TOKEN, at) ? hexEnd(text, at) : text.indexOf(')', at) + 1
  if (end <= at) return []
  return [text.slice(at, end), ...colorTokens(text.slice(end))]
}

function hexEnd(text: string, at: number): number {
  const ends = TOKEN_ENDS.map((end) => text.indexOf(end, at)).filter((index) => index >= 0)
  return ends.length === 0 ? text.length : Math.min(...ends)
}

function imageSource(backgroundImage: string, picture: RawPicture | null): string {
  const start = backgroundImage.indexOf(URL_TOKEN)
  if (start >= 0) return unquoted(enclosedBody(backgroundImage.slice(start + URL_TOKEN.length)))
  if (picture === null) return ''
  if (picture.tag === 'svg') return INLINE_SVG
  if (picture.currentSrc === '') return picture.src
  if (!URL.canParse(picture.currentSrc)) return picture.currentSrc
  const url = new URL(picture.currentSrc)
  return url.origin === picture.origin ? `${url.pathname}${url.search}` : picture.currentSrc
}

function unquoted(text: string): string {
  const trimmed = text.trim()
  const quote = trimmed[0]
  return (quote === '"' || quote === "'") && trimmed.endsWith(quote) ? trimmed.slice(1, -1) : trimmed
}
