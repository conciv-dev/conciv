import {readDifference} from '../hints/text.js'
import type {Agreement, Words} from '../model/stated.js'

export const scoreWords = (words: Words): Agreement => {
  const difference = readDifference(words)
  if (difference === null) return 'agrees'
  return difference === 'unread' ? 'unstated' : 'differs'
}
