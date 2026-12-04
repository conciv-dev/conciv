import type {FakePluginCall} from '@internal/test-utils'
import {unseen} from '../../src/devtools-flight-machine.js'
import {ButtonsChange, type ButtonsRecord} from '../../src/rpc.js'

export function devtoolsHandlers() {
  const stored: {record: ButtonsRecord} = {record: {buttons: unseen, revision: 0}}
  return {
    devtools: () => ({router: true, query: true, base: '/'}),
    devtoolsButtons: () => stored.record,
    setDevtoolsButtons: (input: unknown, call: FakePluginCall) => {
      const write = ButtonsChange.omit({revision: true}).parse(input)
      stored.record = {buttons: write.buttons, revision: stored.record.revision + 1}
      call.emit('rpc.experimental.tanstack.devtoolsButtons', {...stored.record, ...write})
      return stored.record
    },
  }
}
