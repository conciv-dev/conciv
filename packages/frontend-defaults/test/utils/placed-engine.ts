import {createFakeEngine, type FakeEngine} from '@internal/test-utils'
import {shellEngine} from './mount-shell.js'

export const PLACED_SIZE = {panelSize: {width: 500, height: 600}}

export function placedEngine(preferences: Record<string, unknown>): FakeEngine {
  return shellEngine(createFakeEngine({settings: {'project:conciv': preferences}}))
}
