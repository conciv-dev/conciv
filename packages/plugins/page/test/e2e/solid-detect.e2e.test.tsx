import 'solid-js'
import {describe, expect, it} from 'vitest'
import {page} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {detectSolidHost} from '../../src/solid/detect.js'

describe('detecting a Solid host', () => {
  it('finds the host module on a Solid page', () => {
    expect(detectSolidHost()).toMatchObject({kind: 'host', host: {url: expect.stringMatching(/solid-js/)}})
  })

  it('declines in a document that was served no solid-js module, which is every host that is not Solid', async () => {
    const detect = new URL('../../src/solid/detect.ts', import.meta.url).href
    render(() => (
      <iframe
        sandbox="allow-same-origin allow-scripts"
        title="A page with no Solid"
        srcdoc={[
          '<body><script type="module">',
          `const {detectSolidHost} = await import(${JSON.stringify(detect)})`,
          'document.body.append(detectSolidHost().kind)',
          '</script></body>',
        ].join('')}
      />
    ))

    const frame = page.frameLocator(page.getByTitle('A page with no Solid'))
    await expect.element(frame.getByText('no-solid')).toBeVisible()
  })
})
