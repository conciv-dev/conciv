import {toEscapedSelector, type Rule} from 'unocss'
import type {Theme} from '@unocss/preset-wind4'

export const DENSITY_CLASS = 'chat-density'

const SPACING_FALLBACK = '0.25rem'

const NARROW_TOKENS = ['chat-inset-step', 'chat-trace-gutter']

function densityBlock(selector: string): string {
  return `${selector} {\n  --spacing: var(--chat-space, ${SPACING_FALLBACK});\n  --optical-scale: tan(atan2(var(--chat-space, ${SPACING_FALLBACK}), ${SPACING_FALLBACK}));\n}`
}

function narrowBlock(selector: string, narrow: string): string {
  const declarations = NARROW_TOKENS.map((token) => `    --${token}: var(--${token}-narrow);`).join('\n')
  return `@container (max-width: ${narrow}) {\n  ${selector} {\n${declarations}\n  }\n}`
}

export const densityRules: Rule<Theme>[] = [
  [
    new RegExp(`^${DENSITY_CLASS}$`),
    (_match, {rawSelector, theme}) => {
      const selector = toEscapedSelector(rawSelector)
      const narrow = theme.container?.narrow
      if (!narrow) return densityBlock(selector)
      return `${densityBlock(selector)}\n${narrowBlock(selector, narrow)}`
    },
  ],
]
