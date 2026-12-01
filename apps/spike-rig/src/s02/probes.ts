import type {Overlay} from '@internal/overlay'

export type Probe = {selector: string; nth: number; check: string}

type CssRule = {selector: string; properties: string[]}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

function readDeclaredProperties(body: string): string[] {
  return body
    .split(';')
    .map((declaration) => declaration.split(':')[0]?.trim() ?? '')
    .filter((name) => name !== '')
}

type Scan = {depth: number; prelude: string; body: string; blocks: {prelude: string; body: string}[]}

function scanChar(scan: Scan, char: string): Scan {
  if (char === '{') return {...scan, depth: scan.depth + 1, body: scan.depth > 0 ? scan.body + char : scan.body}
  if (char !== '}')
    return scan.depth === 0 ? {...scan, prelude: scan.prelude + char} : {...scan, body: scan.body + char}
  if (scan.depth > 1) return {...scan, depth: scan.depth - 1, body: scan.body + char}
  return {depth: 0, prelude: '', body: '', blocks: [...scan.blocks, {prelude: scan.prelude.trim(), body: scan.body}]}
}

function readCssRules(css: string): CssRule[] {
  const scan = Array.from(stripComments(css)).reduce(scanChar, {depth: 0, prelude: '', body: '', blocks: []})
  return scan.blocks
    .filter((block) => block.prelude !== '' && !block.prelude.startsWith('@'))
    .map((block) => ({selector: block.prelude, properties: readDeclaredProperties(block.body)}))
}

type Op = Overlay['ops'][number]

function insertCheck(position: string): string {
  return position === 'before' || position === 'after' ? 'siblings' : 'children'
}

function readChecks(op: Op): string[] {
  switch (op.kind) {
    case 'hide':
      return ['visible']
    case 'setText':
      return ['text']
    case 'setAttr':
      return [`attr:${op.name}`]
    case 'addClass':
    case 'removeClass':
      return ['class']
    case 'setStyle':
      return Object.keys(op.props).map((property) => `style:${property}`)
    case 'insert':
      return [insertCheck(op.position)]
    case 'move':
      return ['position']
  }
}

function opProbes(op: Op): Probe[] {
  return readChecks(op).map((check) => ({selector: op.target.css, nth: op.target.nth ?? 0, check}))
}

function ruleProbes(rule: CssRule): Probe[] {
  return rule.properties.map((property) => ({selector: rule.selector, nth: 0, check: `style:${property}`}))
}

export function buildProbes(overlay: Overlay): Probe[] {
  const all = [...readCssRules(overlay.css ?? '').flatMap(ruleProbes), ...overlay.ops.flatMap(opProbes)]
  const seen = new Set<string>()
  return all.filter((probe) => {
    const key = JSON.stringify(probe)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function readProbeStates(probes: Probe[]): (string | null)[] {
  const describers: Record<string, (element: Element, name: string) => string> = {
    visible: (element) => String(element.checkVisibility()),
    text: (element) => element.textContent ?? '',
    attr: (element, name) => element.getAttribute(name) ?? '',
    class: (element) => element.getAttribute('class') ?? '',
    style: (element, name) => getComputedStyle(element).getPropertyValue(name),
    siblings: (element) => String(element.parentElement?.children.length ?? 0),
    children: (element) => String(element.children.length),
    position: (element) => {
      const parent = element.parentElement
      const index = parent === null ? '' : Array.prototype.indexOf.call(parent.children, element)
      return `${index}/${parent?.children.length ?? 0}/${parent?.tagName ?? ''}`
    },
  }
  return probes.map((probe) => {
    try {
      const element = document.querySelectorAll(probe.selector)[probe.nth]
      const [kind = '', name = ''] = probe.check.split(/:(.*)/s)
      return element === undefined ? null : (describers[kind]?.(element, name) ?? null)
    } catch {
      return null
    }
  })
}

export function probeStatesScript(probes: Probe[]): string {
  return `(${readProbeStates.toString()})(${JSON.stringify(probes)})`
}

export type WitnessFrame = {t: number; blank: boolean; states: (string | null)[]}

function startWitness(read: (probes: Probe[]) => (string | null)[], probes: Probe[]): void {
  const frames: WitnessFrame[] = []
  const handle = {frames, stopped: false}
  function sample(now: number): void {
    const root = document.documentElement
    const blank = root !== null && getComputedStyle(root).opacity === '0'
    frames.push({t: now, blank, states: read(probes)})
    if (!handle.stopped) requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
  Reflect.set(window, '__s02Witness', handle)
}

export function witnessScript(probes: Probe[]): string {
  return `(${startWitness.toString()})(${readProbeStates.toString()}, ${JSON.stringify(probes)})`
}
