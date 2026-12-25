import {Context} from 'effect'
import type {Slot} from '../pairing/strategies.js'

export type ChosenStrategies = Readonly<Record<Slot, string>>

export const ChosenStrategies = Context.Service<ChosenStrategies>(
  '@conciv/plugin-design-experimental/services/ChosenStrategies',
)
