import {createFakeEngine, type FakeEngine} from '@internal/test-utils'
import {forgetPlace, shellEngine} from './mount-shell.js'

export const PLACED_SIZE = {'panel-size': {width: 500, height: 600}}

export function returningUser(stored: Record<string, unknown>, engine: FakeEngine = createFakeEngine()): FakeEngine {
  forgetPlace(stored)
  return shellEngine(engine)
}
