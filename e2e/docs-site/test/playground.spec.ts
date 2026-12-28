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
  const CLOCK = /^\d\d:\d\d$/
  const JUST_STARTED = /^00:0[12]$/
  const STILL_HELD = /^00:0[1-4]$/
  const TWELVE_SECONDS = /^00:1[2-9]$/

  const demo = (page: Page, title: string): Locator => page.getByRole('figure', {name: title})

  const says = (figure: Locator, word: string): Locator => figure.getByText(word, {exact: true})

  const clock = (figure: Locator): Locator => figure.getByText(CLOCK)

  const speed = (figure: Locator, showing: string): Locator =>
    figure.getByRole('button', {name: `Playback speed, ${showing}x`})

  const control = (figure: Locator, name: string): Locator => figure.getByRole('button', {name})

  test('a demo the reader comes back to resumes at the turn they left', async ({page}) => {
    await page.goto(PLAYGROUND, {waitUntil: 'domcontentloaded'})
    const watched = demo(page, WATCHED)
    await watched.scrollIntoViewIfNeeded()
    await speed(watched, '1').click()
    await expect(says(watched, 'Playing')).toBeVisible()
    await expect(watched.getByText(SECOND_TURN)).toBeVisible()
    await speed(watched, '2').click()
    await demo(page, AWAY).scrollIntoViewIfNeeded()
    await expect(says(watched, 'Waiting')).toBeVisible()
    await watched.scrollIntoViewIfNeeded()
    await expect(says(watched, 'Resuming')).toBeVisible()
    await expect(watched.getByText(SECOND_TURN)).toBeVisible()
    await expect(says(watched, 'Playing')).toBeVisible()
  })

  test('a paused demo the reader scrolls away from comes back alive', async ({page}) => {
    await page.goto(PLAYGROUND, {waitUntil: 'domcontentloaded'})
    const watched = demo(page, WATCHED)
    await watched.scrollIntoViewIfNeeded()
    await speed(watched, '1').click()
    await expect(says(watched, 'Playing')).toBeVisible()
    await control(watched, 'Pause animation').click()
    await expect(says(watched, 'Paused')).toBeVisible()
    await demo(page, AWAY).scrollIntoViewIfNeeded()
    await expect(says(watched, 'Waiting')).toBeVisible()
    await watched.scrollIntoViewIfNeeded()
    await expect(says(watched, 'Playing')).toBeVisible()
    await expect(control(watched, 'Pause animation')).toBeEnabled()
    await expect(control(watched, 'Restart animation')).toBeEnabled()
  })

  test('every demo the reader settles on takes a frame slot', async ({page}) => {
    await page.goto(PLAYGROUND, {waitUntil: 'domcontentloaded'})
    const settle = async (title: string): Promise<void> => {
      const figure = demo(page, title)
      await figure.scrollIntoViewIfNeeded()
      await expect(says(figure, 'Playing')).toBeVisible()
    }
    await settle(QUEUE)
    await settle(POINT)
    await settle(ALLOW)
    await settle(TESTS)
  })

  test('a hidden tab holds the demo where the reader left it', async ({page, browser}) => {
    await page.goto(PLAYGROUND, {waitUntil: 'domcontentloaded'})
    const watched = demo(page, WATCHED)
    await watched.scrollIntoViewIfNeeded()
    await expect(says(watched, 'Playing')).toBeVisible()
    await expect(clock(watched)).toHaveText(JUST_STARTED)
    const front = await browser.newPage()
    await front.bringToFront()
    await front.goto(page.url(), {waitUntil: 'domcontentloaded'})
    const counting = demo(front, WATCHED)
    await counting.scrollIntoViewIfNeeded()
    await speed(counting, '1').click()
    await speed(counting, '2').click()
    await expect(says(counting, 'Playing')).toBeVisible()
    await expect(clock(counting)).toHaveText(TWELVE_SECONDS)
    await page.bringToFront()
    await expect(clock(watched)).toHaveText(STILL_HELD)
    await front.close()
  })
})
