import {TURN_INDEX_MAX} from '../turn-log.js'

export const TURNS_PER_VARIANT = TURN_INDEX_MAX
export const FIRST_CHECKED_AT_MAX = 2
export const VIEWPORT_WIDTH = 1280
export const VIEWPORT_HEIGHT = 800
export const PIXEL_THRESHOLD = 0.1
export const DIFF_RATIO_MAX = 0.02
export const NOISE_RATIO_MAX = 0.002
export const E_PAIRS_MAX = 1
export const E_VARIANTS_REQUIRED = 5
export const MAX_RERUN_TURNS = 3
export const MAX_VOIDED_PROMPTS = 3
export const KAPPA_MIN = 0.6
export const RATERS = ['R1', 'R2'] as const

export type Share = {num: number; den: number}

export const A_B_SHARE: Share = {num: 9, den: 10}
export const C_SHARE: Share = {num: 4, den: 5}
export const D_SHARE: Share = {num: 3, den: 4}
export const WITHIN_ONE_MIN: Share = {num: 85, den: 100}
export const C_MEAN_MIN = 4
export const C_SCORE_MIN = 1
export const C_SCORE_MAX = 5
export const C_PASS_SCORE = 4
