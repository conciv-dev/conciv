import {log} from 'evlog'
import {IosBridge} from '../../src/bridge.js'
import type {IosBridgeMachine} from '../../src/bridge-machine.js'
import {
  NativeToPageSchema,
  PageToNativeSchema,
  type NativeToPageMessage,
  type PageToNativeMessage,
} from '../../src/rpc.js'

type NativePeer = {
  readonly client: IosBridge.NativeClient
  readonly send: (message: NativeToPageMessage) => void
  readonly receive: (type: PageToNativeMessage['type']) => Promise<PageToNativeMessage>
  readonly signal: () => Promise<IosBridgeMachine.NativeSignal>
  readonly state: () => IosBridgeMachine.NativeState
}

function createQueue<T>() {
  const items: T[] = []
  const waiters: ((item: T) => void)[] = []
  return {
    offer: (item: T): void => {
      const waiter = waiters.shift()
      if (waiter) waiter(item)
      else items.push(item)
    },
    take: (): Promise<T> => {
      const item = items.shift()
      return item === undefined ? new Promise((resolve) => waiters.push(resolve)) : Promise.resolve(item)
    },
  }
}

function isAnnouncement(message: PageToNativeMessage): boolean {
  return message.type === 'bridge.ready' || message.type === 'handshake.hello'
}

async function takeOfType(
  posted: ReturnType<typeof createQueue<PageToNativeMessage>>,
  type: PageToNativeMessage['type'],
): Promise<PageToNativeMessage> {
  const message = await posted.take()
  if (message.type === type) return message
  if (isAnnouncement(message)) return takeOfType(posted, type)
  throw new Error(`the page posted ${message.type} while the peer waited for ${type}`)
}

export function connectPeer(options: {clientId: string; apiBase: string; signal: AbortSignal}): NativePeer {
  const posted = createQueue<PageToNativeMessage>()
  const signals = createQueue<IosBridgeMachine.NativeSignal>()
  const client = IosBridge.makeNativeClient({
    ...options,
    post: (message) => posted.offer(PageToNativeSchema.parse(message)),
    publish: signals.offer,
    log,
  })
  return {
    client,
    send: (message) => client.receive(NativeToPageSchema.parse(message)),
    receive: (type) => takeOfType(posted, type),
    signal: signals.take,
    state: client.state,
  }
}
