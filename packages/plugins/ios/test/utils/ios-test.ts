import {makeNativeClient} from '../../src/bridge.js'
import {IosBridgeMachine} from '../../src/bridge-machine.js'
import {
  type NativeToPageMessage,
  NativeToPageSchema,
  type PageToNativeMessage,
  PageToNativeSchema,
} from '../../src/rpc.js'

export function connectPeer(clientId: string) {
  const posted: PageToNativeMessage[] = []
  const signals: IosBridgeMachine.NativeSignal[] = []
  const warnings: unknown[] = []
  let state = IosBridgeMachine.createNativeState({clientId})
  const client = makeNativeClient({
    clientId,
    post: (message) => {
      posted.push(PageToNativeSchema.parse(message))
    },
    onSignal: (signal) => {
      signals.push(signal)
    },
    onState: (next) => {
      state = next
    },
    warn: (detail) => {
      warnings.push(detail)
    },
  })
  client.start()
  return {
    client,
    posted,
    signals,
    warnings,
    send: (message: NativeToPageMessage) => client.receive(NativeToPageSchema.parse(message)),
    incompatible: () => IosBridgeMachine.readIncompatible(state),
    [Symbol.dispose]: client.dispose,
  }
}
