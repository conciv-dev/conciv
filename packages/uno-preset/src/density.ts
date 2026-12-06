import type {CSSObject, Rule} from 'unocss'
import type {Theme} from '@unocss/preset-wind4'

export const DENSITY_CLASS = 'chat-density'

const SPACING_FALLBACK = '0.25rem'

const NARROW_TOKENS = ['chat-inset-step', 'chat-trace-gutter']

const DENSITY: CSSObject = {
  '--spacing': `var(--chat-space, ${SPACING_FALLBACK})`,
  '--optical-scale': `tan(atan2(var(--chat-space, ${SPACING_FALLBACK}), ${SPACING_FALLBACK}))`,
}

const NARROW: CSSObject = Object.fromEntries(NARROW_TOKENS.map((token) => [`--${token}`, `var(--${token}-narrow)`]))

export const densityRules: Rule<Theme>[] = [
  [
    new RegExp(`^${DENSITY_CLASS}$`),
    function* (_match, {theme, symbols}) {
      yield DENSITY
      const narrow = theme.container?.narrow
      if (!narrow) return
      yield {[symbols.parent]: `@container (max-width: ${narrow})`, ...NARROW}
    },
  ],
]
