import 'solid-js'
import {log} from 'evlog'
import {describe, expect, it} from 'vitest'
import {connectSolid} from '../../src/solid/connect.js'
import {detectSolidHost, hostModuleUrl} from '../../src/solid/detect.js'

describe('detecting a Solid host', () => {
  it('finds the host module on a Solid page', () => {
    expect(detectSolidHost()).toMatchObject({kind: 'host', host: {url: expect.stringMatching(/solid-js/)}})
  })

  it('offers only a module this page served as a script, and never one it merely fetched', async () => {
    const planted = `${location.origin}/node_modules/.vite/deps/solid-js.js?planted-as-an-image`
    const image = new Image()
    const settled = new Promise<void>((resolve) => {
      image.addEventListener('load', () => resolve())
      image.addEventListener('error', () => resolve())
    })
    image.src = planted
    await settled
    await expect.poll(() => performance.getEntriesByType('resource').some((entry) => entry.name === planted)).toBe(true)

    const detected = detectSolidHost()
    expect(detected).toMatchObject({kind: 'host', host: {url: expect.stringMatching(/solid-js/)}})
    expect(detected).not.toMatchObject({host: {url: planted}})

    const foreign = 'https://evil.example/node_modules/.vite/deps/solid-js.js'
    expect(hostModuleUrl([{name: foreign, initiatorType: 'script'}])).toBeUndefined()
    await expect(connectSolid({url: foreign}, log)).rejects.toThrow(/not served by this page's own origin/)
  })
})
