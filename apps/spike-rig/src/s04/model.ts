export const WORKSPACES = 3
export const AMENDMENTS_PER_WORKSPACE = 30
export const DISCARD_CASES = 10
const OVERLAY_HEAD = [
  "import type {Overlay} from '@internal/overlay'",
  '',
  'export const overlay: Overlay = {',
  '  v: 1,',
  '  ops: [',
]
const OVERLAY_TAIL = ['  ],', '}']

export type Item = {id: string; sentence: string; ops: string[]}
export type AmendmentKind = 'insert' | 'rewrite' | 'delete'
export type Amendment = {kind: AmendmentKind; index: number; item: Item | null}
export type Claim = {itemId: string; promptLine: number; firstLine: number; lastLine: number}

const SUBJECTS = ['cookie banner', 'newsletter popup', 'chat widget', 'sidebar', 'footer links', 'hero image']
const TEXTS = ['Welcome back', 'Free shipping today', 'Sign in', 'Contact us', 'Read more']
const CLASSES = ['compact', 'muted', 'wide', 'dense']
const COLORS = ['rebeccapurple', 'teal', 'crimson', 'slategray']

function makeRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(random: () => number, values: readonly T[]): T {
  const value = values[Math.floor(random() * values.length)]
  if (value === undefined) throw new Error('empty choice list')
  return value
}

function opLine(id: string, kind: number, revision: number, random: () => number): string {
  const css = revision === 0 ? `.${id}` : `.${id}-r${revision}`
  const base = `{id: '${id}', `
  if (kind === 0) return `    ${base}kind: 'hide', target: {css: '${css}'}},`
  if (kind === 1) {
    return `    ${base}kind: 'setText', target: {css: '${css}'}, text: '${pick(random, TEXTS)} r${revision}'},`
  }
  if (kind === 2)
    return `    ${base}kind: 'addClass', target: {css: '${css}'}, class: '${pick(random, CLASSES)}-r${revision}'},`
  return `    ${base}kind: 'setStyle', target: {css: '${css}'}, props: {color: '${pick(random, COLORS)}'}},`
}

function makeItem(serial: number, revision: number, random: () => number): Item {
  const id = `op-${serial}`
  const opCount = random() < 0.3 ? 2 : 1
  const subject = pick(random, SUBJECTS)
  const sentence =
    revision === 0
      ? `Restyle the ${subject} (item ${serial}).`
      : `Restyle the ${subject} differently (item ${serial}, revision ${revision}).`
  const ops = Array.from({length: opCount}, (_, index) =>
    opLine(`${id}-${index + 1}`, Math.floor(random() * 4), revision, random),
  )
  return {id, sentence, ops}
}

export function renderPrompt(basePrompt: string, items: readonly Item[]): string {
  return `${basePrompt}${items.map((item) => `\n${item.sentence}\n`).join('')}`
}

export function renderOverlay(items: readonly Item[]): string {
  return `${[...OVERLAY_HEAD, ...items.flatMap((item) => item.ops), ...OVERLAY_TAIL].join('\n')}\n`
}

function frontmatterLines(prompt: string): number {
  const lines = prompt.split('\n')
  const second = lines.findIndex((line, index) => index > 0 && line === '---')
  return second + 1
}

export function truthClaims(basePrompt: string, items: readonly Item[]): Claim[] {
  const promptLines = renderPrompt(basePrompt, items).split('\n')
  const overlayLines = renderOverlay(items).split('\n')
  const offset = frontmatterLines(basePrompt)
  return items.map((item) => {
    const promptIndex = promptLines.indexOf(item.sentence)
    const firstIndex = overlayLines.indexOf(item.ops[0] ?? '')
    const lastIndex = overlayLines.indexOf(item.ops[item.ops.length - 1] ?? '')
    if (promptIndex < 0 || firstIndex < 0 || lastIndex < 0) throw new Error(`item ${item.id} is not rendered`)
    return {itemId: item.id, promptLine: promptIndex + 1 - offset, firstLine: firstIndex + 1, lastLine: lastIndex + 1}
  })
}

export function anchorClaim(basePrompt: string): Claim {
  const lines = basePrompt.split('\n')
  const intro = lines.findIndex((line) => line.startsWith('This variant restyles'))
  if (intro < 0) throw new Error('the base prompt has no intro sentence')
  return {itemId: 'anchor', promptLine: intro + 1 - frontmatterLines(basePrompt), firstLine: 3, lastLine: 5}
}

function kindAt(step: number): AmendmentKind {
  if (step <= 4) return 'insert'
  const cycle = (step - 5) % 3
  if (cycle === 0) return 'rewrite'
  return cycle === 1 ? 'delete' : 'insert'
}

export type Script = {amendments: Amendment[]; states: Item[][]}

export function buildScript(seed: number, count: number): Script {
  const random = makeRandom(seed)
  const amendments: Amendment[] = []
  const states: Item[][] = []
  let items: Item[] = []
  let serial = 0
  for (let step = 1; step <= count; step++) {
    const kind = kindAt(step)
    if (kind === 'insert') {
      serial += 1
      const index = items.length === 0 ? 0 : Math.floor(random() * items.length)
      const item = makeItem(serial, 0, random)
      items = [...items.slice(0, index), item, ...items.slice(index)]
      amendments.push({kind, index, item})
    }
    if (kind === 'rewrite') {
      const index = Math.floor(random() * items.length)
      const previous = items[index]
      if (previous === undefined) throw new Error('nothing to rewrite')
      const revision = step
      const fresh = makeItem(Number(previous.id.slice(3)), revision, random)
      items = items.map((item, position) => (position === index ? fresh : item))
      amendments.push({kind, index, item: fresh})
    }
    if (kind === 'delete') {
      const index = Math.floor(random() * items.length)
      items = items.filter((_, position) => position !== index)
      amendments.push({kind, index, item: null})
    }
    states.push(items)
  }
  return {amendments, states}
}
