import {mintFingerprint} from './fingerprint.js'
import type {CssomNode} from './nodes.js'
import type {Fingerprint, Tree} from './tree.js'

const SCORED_PROPERTIES: readonly string[] = [
  'background-color',
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'line-height',
  'letter-spacing',
  'border-radius',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'outline-width',
  'outline-style',
  'outline-color',
  'outline-offset',
  'box-shadow',
  'filter',
  'backdrop-filter',
  'opacity',
]

const NOTHING_SCORED = 0

const readScoredProperties = (node: CssomNode): Readonly<Record<string, string>> => {
  const read: Record<string, string> = {}
  for (const property of SCORED_PROPERTIES) {
    const value = node.properties[property]
    if (value !== undefined) read[property] = value
  }
  return read
}

export type Appearance = Readonly<Record<string, Fingerprint>>

export const readAppearance = (styles: Tree<CssomNode>): Appearance =>
  Object.fromEntries(
    Object.entries(styles.byKey).flatMap(([key, node]): readonly (readonly [string, Fingerprint])[] => {
      const scored = readScoredProperties(node)
      return Object.keys(scored).length === NOTHING_SCORED ? [] : [[key, mintFingerprint(scored)]]
    }),
  )
