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

type Answered =
  | {readonly document: FigmaNodesDocument}
  | {readonly missed: 'nothing'; readonly detail: string}
  | {readonly missed: 'unreadable'; readonly detail: string}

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

const SPOKEN = /\S\s\S/u

const readsAsASentence = (text: string): boolean => SPOKEN.test(text)

type Refused = {readonly text: string; readonly refusal: string}

const quoting = (refused: readonly Refused[]): string =>
  refused.map(({refusal, text}) => `${refusal}; it answered: ${text.slice(0, QUOTED)}`).join(' — and — ')

const SPOKE_SEVERAL = 'more than one of its parts reads as a sentence, so every one of them is quoted'

const SPOKE_NONE = 'no part of it reads as a sentence, so this falls back to quoting the first part it answered with'

export const readScriptAnswer = (texts: readonly string[]): Answered => {
  const refused: Refused[] = []
  for (const text of texts) {
    const parsed = FigmaNodesDocumentSchema.safeParse(parsedJson(text))
    if (parsed.success) return {document: parsed.data}
    refused.push({text, refusal: z.prettifyError(parsed.error)})
  }
  if (refused.length === 0) return {missed: 'nothing', detail: SAID_NOTHING}
  const spoken = refused.filter(({text}) => readsAsASentence(text))
  if (spoken.length === 0) return {missed: 'unreadable', detail: `${SPOKE_NONE}: ${quoting(refused.slice(0, 1))}`}
  if (spoken.length > 1) return {missed: 'unreadable', detail: `${SPOKE_SEVERAL}: ${quoting(spoken)}`}
  return {missed: 'unreadable', detail: quoting(spoken)}
}
