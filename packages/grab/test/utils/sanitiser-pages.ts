import {z} from 'zod'
import {RedactionKindSchema} from '../../src/capture/schema.js'

const SeedSchema = z.object({kind: z.union([RedactionKindSchema, z.literal('ambient')]), value: z.string()})
const PageSchema = z.object({name: z.string(), url: z.string(), seeds: z.array(SeedSchema)})

export const SITE_KEY = 'shop.fixture.test'
export const TEXT_NODE_MAX = 120

export function byteLength(value: string): number {
  return new TextEncoder().encode(value).length
}

export type Seed = z.infer<typeof SeedSchema>
export type FixturePage = z.infer<typeof PageSchema> & {html: string}

const htmlFiles = import.meta.glob<string>('../fixtures/sanitiser/*.html', {
  eager: true,
  query: '?raw',
  import: 'default',
})
const manifestFiles = import.meta.glob<unknown>('../fixtures/sanitiser/pages.json', {eager: true, import: 'default'})

export const fixturePages: FixturePage[] = Object.values(manifestFiles).flatMap((manifest) =>
  z
    .array(PageSchema)
    .parse(manifest)
    .map((page) => {
      const html = htmlFiles[`../fixtures/sanitiser/${page.name}.html`]
      if (html === undefined) throw new Error(`fixture page ${page.name} has no html file`)
      return {...page, html}
    }),
)

export function withPage<T>(page: {html: string; url: string}, run: () => T): T {
  const parsed = new DOMParser().parseFromString(page.html, 'text/html')
  history.replaceState(null, '', page.url)
  document.title = parsed.title
  document.body.replaceChildren(...Array.from(parsed.body.childNodes, (node) => document.importNode(node, true)))
  try {
    return run()
  } finally {
    document.body.replaceChildren()
    history.replaceState(null, '', '/')
  }
}

export function outlineTextNodes(outline: string): string[] {
  const parsed = new DOMParser().parseFromString(outline, 'text/html')
  const found: string[] = []
  const visit = (node: Node): void => {
    if (node.nodeType === 3) found.push(node.nodeValue ?? '')
    node.childNodes.forEach(visit)
  }
  visit(parsed.body)
  return found
}

const NOT_VISIBLE = ['script', 'style', 'noscript', 'template', 'svg', 'head', 'datalist', 'textarea', 'select']

export function visibleTextNodes(root: Element): string[] {
  if (NOT_VISIBLE.includes(root.localName) || root.hasAttribute('hidden') || root.hasAttribute('contenteditable'))
    return []
  return Array.from(root.childNodes).flatMap((child) => {
    if (child.nodeType === 3) return [(child.nodeValue ?? '').replace(/\s+/g, ' ').trim()].filter((text) => text !== '')
    return child.nodeType === 1 && child instanceof Element ? visibleTextNodes(child) : []
  })
}
