import {page} from 'vitest/browser'
import {describe, expect, test} from 'vitest'
import {PANE_SESSION} from '../utils/sample-data.js'
import {paneEngine} from '../utils/sample-engines.js'
import {Panel, Plugin} from '@conciv/frontend-plugin-api'
import {holdFonts, mountShell, readStripGeometry, type ShellPlugin} from '../utils/mount-shell.js'

describe('a view tab revealed in a widget the host page has scaled down', () => {
  const views = Array.from({length: 14}, (_, index) => ({id: `view-${index + 1}`, title: `View ${index + 1}`}))

  const stripPlugin: ShellPlugin = {
    id: 'strip',
    plugin: Plugin.define({
      setup(ctx) {
        ctx.add(Panel, {
          id: 'strip',
          region: 'pane',
          list: () => views.map((view) => ({...view, pinned: true})),
          render: () => <p>The strip panel</p>,
        })
      },
    }),
  }

  test('the widget opens on a view past the end of the strip and shows that tab whole once its fonts arrive, with the far end of the strip scrolled out of sight', async () => {
    const fonts = holdFonts()
    await mountShell({
      engine: paneEngine(),
      initialEntries: [`/panel/${PANE_SESSION}/strip:view-14?open=true`],
      plugins: [stripPlugin],
      hostScale: 0.5,
    })

    const opened = page.getByRole('tab', {name: 'View 14'})
    await expect.element(opened).toBeVisible()
    const revealed = readStripGeometry(
      'the reveal has run, the fonts are still held',
      opened.element(),
      fonts.loadingdone(),
    )
    await fonts.arrive()
    const settled = readStripGeometry('the fonts have arrived and laid out', opened.element(), fonts.loadingdone())
    console.log(`view-strip-reveal geometry ${JSON.stringify({revealed, settled})}`)

    await expect.element(opened).toBeInViewport({ratio: 0.99})
    await expect.element(page.getByRole('tab', {name: 'Chat'})).not.toBeInViewport()
  })
})
