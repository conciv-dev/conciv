import {expect, test, type Locator, type Page} from '@playwright/test'

test.describe('the docs playground follows the reader', () => {
  const PLAYGROUND = '/docs/playground'
  const WATCHED = 'A first session'
  const QUEUE = 'Send, then queue the next message'
  const POINT = 'Point at an element and change it'
  const ALLOW = 'Allow a change once'
  const TESTS = 'Run the tests live'
  const AWAY = 'Ask the dev server about a build error'
  const SECOND_TURN = 'Turn 2 / 2'
  const STATUS = /^(?:Waiting|Ready|Resuming|Playing|Paused|Done)$/
  const CLOCK = /^\d\d:\d\d$/
  const MIDWAY = /^00:0[5-9]$/

  const demo = (page: Page, title: string): Locator => page.getByRole('figure', {name: title, exact: true})

  const status = (figure: Locator): Locator => figure.getByText(STATUS)

  const clock = (figure: Locator): Locator => figure.getByText(CLOCK)

  const speed = (figure: Locator, showing: string): Locator =>
    figure.getByRole('button', {name: `Playback speed, ${showing}x`})

  const control = (figure: Locator, name: string): Locator => figure.getByRole('button', {name})

  const tookASlot = (figure: Locator): Promise<void> => expect(status(figure)).not.toHaveText('Waiting')

  const reads = (figure: Locator, word: string): Promise<void> => expect(status(figure)).toHaveText(word)

  const plays = async (figure: Locator): Promise<void> => {
    await tookASlot(figure)
    await reads(figure, 'Playing')
  }

  const onScreen = async (figure: Locator): Promise<void> => {
    await figure.scrollIntoViewIfNeeded()
    await plays(figure)
  }

  test('a demo the reader comes back to resumes at the turn they left', async ({page}) => {
    await page.goto(PLAYGROUND, {waitUntil: 'domcontentloaded'})
    const watched = demo(page, WATCHED)
    await onScreen(watched)
    await expect(clock(watched)).toHaveText(MIDWAY)
    await expect(watched.getByText(SECOND_TURN)).toBeVisible()
    await speed(watched, '1').click()
    await speed(watched, '2').click()
    await demo(page, AWAY).scrollIntoViewIfNeeded()
    await reads(watched, 'Waiting')
    await watched.scrollIntoViewIfNeeded()
    await reads(watched, 'Resuming')
    await expect(watched.getByText(SECOND_TURN)).toBeVisible()
    await reads(watched, 'Playing')
  })

  test('a paused demo the reader scrolls away from comes back alive', async ({page}) => {
    await page.goto(PLAYGROUND, {waitUntil: 'domcontentloaded'})
    const watched = demo(page, WATCHED)
    await onScreen(watched)
    await control(watched, 'Pause animation').click()
    await reads(watched, 'Paused')
    await demo(page, AWAY).scrollIntoViewIfNeeded()
    await reads(watched, 'Waiting')
    await watched.scrollIntoViewIfNeeded()
    await plays(watched)
    await expect(control(watched, 'Pause animation')).toBeEnabled()
    await expect(control(watched, 'Restart animation')).toBeEnabled()
  })

  test('every demo the reader settles on takes a frame slot', async ({page}) => {
    await page.goto(PLAYGROUND, {waitUntil: 'domcontentloaded'})
    await onScreen(demo(page, QUEUE))
    await onScreen(demo(page, POINT))
    await onScreen(demo(page, ALLOW))
    await onScreen(demo(page, TESTS))
  })
})
