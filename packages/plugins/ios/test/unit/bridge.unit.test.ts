import {describe, expect, test} from 'vitest'
import type {ImagePreview} from '@conciv/grab'
import {connectPeer} from '../utils/ios-test.js'
import {IosBridgeMachine} from '../../src/bridge-machine.js'

describe('the native app talks to the widget', () => {
  const it = test.extend<{signal: AbortSignal}>({
    signal: async ({task: _task}, use) => {
      const scope = new AbortController()
      await use(scope.signal)
      scope.abort()
    },
  })

  it('the native peer shakes hands, opens and closes the panel and answers a grab; an incompatible version is refused', async ({
    signal,
  }) => {
    const apiBase = 'http://127.0.0.1:4111'
    const peer = connectPeer({clientId: 'page', apiBase, signal})

    expect(await peer.receive('bridge.ready')).toEqual({v: 1, type: 'bridge.ready'})
    expect(await peer.receive('handshake.hello')).toEqual({
      v: 1,
      type: 'handshake.hello',
      minV: 1,
      maxV: 1,
      clientId: 'page',
      bundleReady: true,
    })
    peer.send({v: 1, seq: 1, type: 'handshake', apiBase, token: null})
    expect(await peer.receive('bridge.ack')).toEqual({v: 1, type: 'bridge.ack', seq: 1})
    expect(IosBridgeMachine.readIncompatible(peer.state())).toBeNull()

    peer.send({v: 1, seq: 2, type: 'open'})
    expect(await peer.receive('bridge.ack')).toEqual({v: 1, type: 'bridge.ack', seq: 2})
    expect(await peer.signal()).toEqual({type: 'open'})

    peer.send({v: 1, seq: 3, type: 'close'})
    expect(await peer.receive('bridge.ack')).toEqual({v: 1, type: 'bridge.ack', seq: 3})
    expect(await peer.signal()).toEqual({type: 'close'})

    const preview: ImagePreview = {kind: 'image', dataUrl: 'data:image/png;base64,AAAA', width: 120, height: 44}
    const rect = {x: 16, y: 600, width: 120, height: 44}
    const answered = peer.client.pick('activate')
    expect(await peer.receive('grab.pick')).toEqual({
      v: 1,
      type: 'grab.pick',
      requestId: 'page-pick-1',
      mode: 'activate',
    })
    peer.send({
      v: 1,
      seq: 4,
      type: 'grabResult',
      requestId: 'page-pick-1',
      grab: {text: 'Pay button', preview, rect, source: null},
      reason: null,
    })
    expect(await peer.receive('bridge.ack')).toEqual({v: 1, type: 'bridge.ack', seq: 4})
    expect(await answered).toEqual({text: 'Pay button', preview, rect, source: null})

    const cancelledByNative = peer.client.pick('comment')
    expect(await peer.receive('grab.pick')).toEqual({
      v: 1,
      type: 'grab.pick',
      requestId: 'page-pick-2',
      mode: 'comment',
    })
    peer.send({v: 1, seq: 5, type: 'grabResult', requestId: 'page-pick-2', grab: null, reason: 'cancelled'})
    expect(await peer.receive('bridge.ack')).toEqual({v: 1, type: 'bridge.ack', seq: 5})
    expect(await cancelledByNative).toBeNull()

    const cancelledByPage = peer.client.pick('activate')
    expect(await peer.receive('grab.pick')).toEqual({
      v: 1,
      type: 'grab.pick',
      requestId: 'page-pick-3',
      mode: 'activate',
    })
    peer.client.cancel()
    expect(await peer.receive('grab.cancel')).toEqual({v: 1, type: 'grab.cancel', requestId: 'page-pick-3'})
    expect(await cancelledByPage).toBeNull()

    peer.client.panelToggled({open: true, connected: true, mascotRect: rect})
    expect(await peer.receive('host.panelToggled')).toEqual({
      v: 1,
      type: 'host.panelToggled',
      open: true,
      connected: true,
      mascotRect: rect,
    })

    const newer = connectPeer({clientId: 'newer', apiBase, signal})
    expect(await newer.receive('handshake.hello')).toEqual({
      v: 1,
      type: 'handshake.hello',
      minV: 1,
      maxV: 1,
      clientId: 'newer',
      bundleReady: true,
    })
    newer.send({v: 2, seq: 1, type: 'handshake', apiBase, token: null})
    expect(await newer.receive('bridge.ack')).toEqual({v: 1, type: 'bridge.ack', seq: 1})
    expect(IosBridgeMachine.readIncompatible(newer.state())).toEqual({nativeMinV: 2, nativeMaxV: 2})

    const older = connectPeer({clientId: 'older', apiBase, signal})
    older.send({v: 0, seq: 1, type: 'handshake', apiBase, token: null})
    expect(await older.receive('bridge.ack')).toEqual({v: 1, type: 'bridge.ack', seq: 1})
    expect(IosBridgeMachine.readIncompatible(older.state())).toEqual({nativeMinV: 0, nativeMaxV: 0})
  })
})
