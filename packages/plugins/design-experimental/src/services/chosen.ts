import {Context} from 'effect'
import type {ChosenStrategies as Chosen} from '../model/run.js'

export const ChosenStrategies = Context.Service<Chosen>('@conciv/plugin-design-experimental/services/ChosenStrategies')
