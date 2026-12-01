import {parseFragment, type DefaultTreeAdapterTypes} from 'parse5'

type Pick = <T>(items: readonly T[]) => T

const ALLOWED_TAGS = ['div', 'span', 'p', 'a', 'ul', 'ol', 'li', 'strong', 'em', 'img', 'h1', 'h2', 'section', 'button']
const OTHER_TAGS = [
  'script',
  'style',
  'iframe',
  'form',
  'input',
  'textarea',
  'select',
  'object',
  'embed',
  'svg',
  'math',
  'template',
  'noscript',
  'table',
  'link',
  'meta',
  'base',
  'br',
]
const SAFE_ATTRIBUTES = [
  'class="a b"',
  'title="t"',
  'lang="en"',
  'role="note"',
  'aria-label="x"',
  'data-x="1"',
  'hidden',
  'style="color:red"',
]
const RISKY_ATTRIBUTES = [
  'onclick="alert(1)"',
  'onerror=alert(1)',
  'ONLOAD="x"',
  'onmouseover="x"',
  'id="x"',
  'srcset="https://x.test/a.png 1x"',
  'ping="https://x.test/p"',
  'style="background:url(https://x.test/a.png)"',
  'href="javascript:alert(1)"',
  'href=" JaVaScRiPt:alert(1)"',
  'href="java&#9;script:alert(1)"',
  'href="&#106;avascript:alert(1)"',
  'href="//evil.test/"',
  'href="https://x.test/"',
  'href="/relative"',
  'href="mailto:a@b.test"',
  'src="https://x.test/a.png"',
  'src="data:image/png;base64,AAAA"',
  'src="javascript:alert(1)"',
  'rel="noopener"',
  'rel="nofollow"',
  'type="button"',
  'type="submit"',
  'target="_blank"',
  'formaction="javascript:x"',
]
const TEXTS = [
  'hello',
  'Prices include tax.',
  '&lt;script&gt;',
  'a &amp; b',
  '<',
  '>',
  '"',
  "'",
  '\u0000',
  'é\u{1f600}',
]

function pickFrom(random: () => number): Pick {
  return (items) => {
    const item = items[Math.floor(random() * items.length)]
    if (item === undefined) throw new Error('the pool is empty')
    return item
  }
}

function generateAttributes(random: () => number, pick: Pick): string {
  const count = Math.floor(random() * 4)
  return Array.from({length: count}, () => (random() < 0.6 ? pick(SAFE_ATTRIBUTES) : pick(RISKY_ATTRIBUTES)))
    .map((attribute) => ` ${attribute}`)
    .join('')
}

function generateNode(random: () => number, pick: Pick, depth: number): string {
  const roll = random()
  if (roll < 0.25 || depth > 4) return pick(TEXTS)
  if (roll < 0.3) return '<!-- c -->'
  const tag = random() < 0.8 ? pick(ALLOWED_TAGS) : pick(OTHER_TAGS)
  const children = Array.from({length: Math.floor(random() * 3)}, () => generateNode(random, pick, depth + 1)).join('')
  const closed = random() < 0.9 ? `</${tag}>` : ''
  return `<${tag}${generateAttributes(random, pick)}>${children}${closed}`
}

export function makeRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

export function generateHtml(random: () => number): string {
  const pick = pickFrom(random)
  return Array.from({length: 1 + Math.floor(random() * 4)}, () => generateNode(random, pick, 0)).join('')
}

const DENIED_TAGS = ['script', 'style', 'iframe', 'form', 'input', 'textarea', 'select', 'object', 'embed']

function collectElements(root: DefaultTreeAdapterTypes.ParentNode): DefaultTreeAdapterTypes.Element[] {
  const found: DefaultTreeAdapterTypes.Element[] = []
  const pending: DefaultTreeAdapterTypes.Node[] = [root]
  while (pending.length > 0) {
    const node = pending.pop()
    if (!node) continue
    if ('tagName' in node) found.push(node)
    if ('content' in node) pending.push(node.content)
    if ('childNodes' in node) pending.push(...node.childNodes)
  }
  return found
}

function stripUrlPrefix(value: string): string {
  const text = value.replace(/[\t\n\r]/g, '')
  let start = 0
  while (start < text.length && text.charCodeAt(start) <= 32) start += 1
  return text.slice(start)
}

export function findMarkupViolations(html: string): string[] {
  const elements = collectElements(parseFragment(html))
  return elements.flatMap((element) => [
    ...(DENIED_TAGS.includes(element.tagName) ? [`denied tag ${element.tagName}`] : []),
    ...element.attrs.flatMap((attribute) => [
      ...(attribute.name.startsWith('on') ? [`event handler ${attribute.name}`] : []),
      ...(/^javascript:/i.test(stripUrlPrefix(attribute.value)) ? [`javascript url in ${attribute.name}`] : []),
    ]),
  ])
}
