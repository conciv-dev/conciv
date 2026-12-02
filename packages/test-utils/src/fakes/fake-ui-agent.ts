import {UiAgent} from '@conciv/protocol/ui-agent'
import type {FakePluginHandler} from './fake-types.js'

export function createUiAgent() {
  const handlers: Readonly<Record<string, FakePluginHandler>> = {
    result: (input) => {
      UiAgent.methods.result.input.parse(input)
    },
    allow: (input) => {
      UiAgent.methods.allow.input.parse(input)
      return {answer: 'yes'}
    },
    changed: (input) => {
      UiAgent.methods.changed.input.parse(input)
    },
  }
  return {handlers}
}
