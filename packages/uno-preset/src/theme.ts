import type {Theme} from '@unocss/preset-wind4'
import {colors} from './colors.js'
import {animation} from './animation.js'
import {text, lineHeight, letterSpacing} from './type-scale.js'
import {dataStates, ariaStates} from './variants.js'
import {container} from './panel.js'

export {neutralColors, statusColors, statusTextColors, statusTextUtilities} from './colors.js'
export {shadows} from './shadow.js'

export const variablePrefix = 'unx-'

export const theme = {
  colors,
  radius: {xs: '3px', sm: '4px', md: '4px', lg: '8px', xl: '12px', pill: '999px'},
  font: {
    sans: "'Source Sans 3', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace",
    display: "'Archivo', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
  ease: {
    out: 'cubic-bezier(0.22, 1, 0.36, 1)',
    'in-out': 'cubic-bezier(0.4, 0, 0.2, 1)',
    expo: 'cubic-bezier(0.16, 1, 0.3, 1)',
  },
  shadow: {sm: 'var(--shadow-sm)', lg: 'var(--shadow-lg)'},
  animation,
  text,
  leading: lineHeight,
  tracking: letterSpacing,
  data: dataStates,
  aria: ariaStates,
  container,
} satisfies Theme
