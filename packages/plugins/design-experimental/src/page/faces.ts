import {defersToTheSystem, stackFamilies, type Drawn} from '../hints/typeface.js'

type View = Window & typeof globalThis

export type FaceProbe = (stack: string | undefined) => Drawn

const SAMPLE = 'mmmmmmmmmmlliWOA0123'

const PROBE_SIZE = '72px'

const BASELINES: readonly string[] = ['monospace', 'serif', 'sans-serif']

const NO_CANVAS = 'this document gave the reader no canvas to measure a face on, so which face drew here was never read'

const NO_STACK = 'the page names no font-family here, so which face drew here was never read'

const QUOTES = /["']/gu

const quoted = (family: string): string => `"${family.replaceAll(QUOTES, '')}"`

const measureWidth = (input: {readonly context: CanvasRenderingContext2D; readonly font: string}): number => {
  input.context.font = input.font
  return input.context.measureText(SAMPLE).width
}

const canSupply = (input: {
  readonly context: CanvasRenderingContext2D
  readonly family: string
  readonly baselines: readonly number[]
}): boolean =>
  BASELINES.some(
    (generic, at) =>
      measureWidth({context: input.context, font: `${PROBE_SIZE} ${quoted(input.family)}, ${generic}`}) !==
      input.baselines[at],
  )

export const createFaceProbe = (view: View): FaceProbe => {
  const context = view.document.createElement('canvas').getContext('2d')
  if (context === null) return () => ({drew: 'unread', why: NO_CANVAS})
  const baselines = BASELINES.map((generic) => measureWidth({context, font: `${PROBE_SIZE} ${generic}`}))
  const held = new Map<string, Drawn>()
  const read = (stack: string): Drawn => {
    const absent: string[] = []
    for (const family of stackFamilies(stack)) {
      if (defersToTheSystem(family)) return {drew: 'deferred', to: family, absent}
      if (canSupply({context, family, baselines})) return {drew: 'family', family, absent}
      absent.push(family)
    }
    return {drew: 'default', absent}
  }
  return (stack) => {
    const written = (stack ?? '').trim()
    if (written === '') return {drew: 'unread', why: NO_STACK}
    const seen = held.get(written)
    if (seen !== undefined) return seen
    const drawn = read(written)
    held.set(written, drawn)
    return drawn
  }
}
