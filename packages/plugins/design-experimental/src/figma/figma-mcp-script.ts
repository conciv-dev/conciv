import {z} from 'zod'
import {FigmaNodesDocumentSchema, type FigmaNodesDocument} from './figma-schema.js'
import {readWindowDocument} from './window-document.js'

const A_FIGMA_NODE_ID = /^[\dA-Za-z:;_-]+$/u

export const namesAFigmaNode = (node: string): boolean => A_FIGMA_NODE_ID.test(node)

export const FIGMA_SCRIPT_SAYS =
  'Read the node and its subtree and return it as a Figma nodes document. This script only reads: it names no property setter and no node-creating call.'

export const figmaReadScript = (node: string): string => {
  const id = JSON.stringify(node)
  return [
    `const asked = await figma.getNodeByIdAsync(${id})`,
    `if (asked === null) return {nodes: {[${id}]: null}}`,
    `return (${String(readWindowDocument)})(figma, ${id})`,
  ].join('\n')
}

type Answered = {readonly document: FigmaNodesDocument} | {readonly detail: string}

const parsedJson = (raw: string): unknown => {
  try {
    const once: unknown = JSON.parse(raw)
    if (typeof once !== 'string') return once
    return JSON.parse(once)
  } catch {
    return null
  }
}

const SAID_NOTHING = 'it answered with no content at all'

const QUOTED = 400

export const readScriptAnswer = (texts: readonly string[]): Answered => {
  const refusals: string[] = []
  for (const text of texts) {
    const parsed = FigmaNodesDocumentSchema.safeParse(parsedJson(text))
    if (parsed.success) return {document: parsed.data}
    refusals.push(z.prettifyError(parsed.error))
  }
  const [first] = refusals
  if (first === undefined) return {detail: SAID_NOTHING}
  return {detail: `${first}; it answered: ${(texts[0] ?? '').slice(0, QUOTED)}`}
}
