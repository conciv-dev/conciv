import {describe, expect, it} from 'vitest'
import type {ImagePreview} from '@conciv/grab'
import {connectPeer} from '../utils/ios-test.js'

describe('the native app talks to the widget', () => {
  it('the native peer shakes hands, opens and closes the panel and answers a grab; an incompatible version is refused', async () => {
    const apiBase = 'http://127.0.0.1:4111'
    using peer = connectPeer('page')

    expect(peer.posted.shift()).toEqual({v: 1, type: 'bridge.ready'})
    expect(peer.posted.shift()).toEqual({
      v: 1,
      type: 'handshake.hello',
      minV: 1,
      maxV: 1,
      clientId: 'page',
      bundleReady: true,
    })
    peer.send({v: 1, seq: 1, type: 'handshake', apiBase, token: null})
    expect(peer.posted.shift()).toEqual({v: 1, type: 'bridge.ack', seq: 1})
    expect(peer.incompatible()).toBeNull()

    peer.send({v: 1, seq: 2, type: 'open'})
    expect(peer.posted.shift()).toEqual({v: 1, type: 'bridge.ack', seq: 2})
    expect(peer.signals.shift()).toEqual({type: 'open'})

    peer.send({v: 1, seq: 3, type: 'close'})
    expect(peer.posted.shift()).toEqual({v: 1, type: 'bridge.ack', seq: 3})
    expect(peer.signals.shift()).toEqual({type: 'close'})

    const preview: ImagePreview = {kind: 'image', dataUrl: 'data:image/png;base64,AAAA', width: 120, height: 44}
    const rect = {x: 16, y: 600, width: 120, height: 44}
    const answered = peer.client.pick('activate')
    expect(peer.posted.shift()).toEqual({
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
    expect(peer.posted.shift()).toEqual({v: 1, type: 'bridge.ack', seq: 4})
    expect(await answered).toEqual({text: 'Pay button', preview, rect, source: null})

    const cancelledByNative = peer.client.pick('comment')
    expect(peer.posted.shift()).toEqual({
      v: 1,
      type: 'grab.pick',
      requestId: 'page-pick-2',
      mode: 'comment',
    })
    peer.send({v: 1, seq: 5, type: 'grabResult', requestId: 'page-pick-2', grab: null, reason: 'cancelled'})
    expect(peer.posted.shift()).toEqual({v: 1, type: 'bridge.ack', seq: 5})
    expect(await cancelledByNative).toBeNull()

    const cancelledByPage = peer.client.pick('activate')
    expect(peer.posted.shift()).toEqual({
      v: 1,
      type: 'grab.pick',
      requestId: 'page-pick-3',
      mode: 'activate',
    })
    peer.client.cancel()
    expect(peer.posted.shift()).toEqual({v: 1, type: 'grab.cancel', requestId: 'page-pick-3'})
    expect(await cancelledByPage).toBeNull()

    peer.client.panelToggled({open: true, connected: true, mascotRect: rect})
    expect(peer.posted.shift()).toEqual({
      v: 1,
      type: 'host.panelToggled',
      open: true,
      connected: true,
      mascotRect: rect,
    })

    const replaced = peer.client.pick('activate')
    const current = peer.client.pick('comment')
    expect(await replaced).toBeNull()
    peer.send({v: 1, seq: 6, type: 'grabResult', requestId: 'page-pick-4', grab: null, reason: 'cancelled'})
    expect(peer.warnings).toContain('dropping stale grabResult for page-pick-4')
    peer.client.receive({type: 'grabResult', requestId: 'page-pick-5'})
    await expect(current).rejects.toMatchObject({code: 'ios.PICK_UNPARSEABLE'})
    expect(peer.warnings).toContain('dropping unparseable native call')

    const unfinished = peer.client.pick('activate')
    peer.client.dispose()
    expect(await unfinished).toBeNull()
    expect(peer.posted.at(-1)).toMatchObject({type: 'grab.pick', requestId: 'page-pick-6'})

    using newer = connectPeer('newer')
    expect(newer.posted.shift()).toEqual({v: 1, type: 'bridge.ready'})
    expect(newer.posted.shift()).toEqual({
      v: 1,
      type: 'handshake.hello',
      minV: 1,
      maxV: 1,
      clientId: 'newer',
      bundleReady: true,
    })
    newer.send({v: 2, seq: 1, type: 'handshake', apiBase, token: null})
    expect(newer.posted.shift()).toEqual({v: 1, type: 'bridge.ack', seq: 1})
    expect(newer.incompatible()).toEqual({nativeMinV: 2, nativeMaxV: 2})

    using older = connectPeer('older')
    expect(older.posted.splice(0).map((message) => message.type)).toEqual(['bridge.ready', 'handshake.hello'])
    older.send({v: 0, seq: 1, type: 'handshake', apiBase, token: null})
    expect(older.posted.shift()).toEqual({v: 1, type: 'bridge.ack', seq: 1})
    expect(older.incompatible()).toEqual({nativeMinV: 0, nativeMaxV: 0})
  })
})
