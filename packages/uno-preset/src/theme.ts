import type {Theme} from '@unocss/preset-wind4'
import {colors} from './colors.js'
import {radius} from './radius.js'
import {font} from './fonts.js'
import {ease} from './easing.js'
import {animation} from './animation.js'
import {text, lineHeight, letterSpacing} from './type-scale.js'
import {duration} from './duration.js'
import {dataStates, ariaStates} from './variants.js'
import {container} from './panel.js'

export {neutralColors, statusColors, statusTextColors, statusTextUtilities} from './colors.js'
export {shadows} from './shadow.js'

export const variablePrefix = 'unx-'

export const theme = {
  colors,
  radius,
  font,
  ease,
  animation,
  text,
  leading: lineHeight,
  tracking: letterSpacing,
  duration,
  data: dataStates,
  aria: ariaStates,
  container,
} satisfies Theme
