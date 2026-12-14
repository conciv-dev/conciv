import {mergeConfig} from '@internal/uno-preset/merge'
import {extendTailwindMerge} from 'tailwind-merge'

export const cn = extendTailwindMerge<string>(mergeConfig)
