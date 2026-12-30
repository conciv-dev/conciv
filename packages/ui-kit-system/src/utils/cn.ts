import {extendTailwindMerge} from 'tailwind-merge'
import {mergeConfig} from '@internal/uno-preset/merge'

export const cn = extendTailwindMerge<string>(mergeConfig)
