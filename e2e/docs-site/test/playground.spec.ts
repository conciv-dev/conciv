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
  const ZERO = '00:00'
  const MIDWAY = /^00:0[5-9]$/
  const HALFWAY = /^00:0[6-9]$/
  const TWELVE_SECONDS = /^00:1[2-9]$/
  const HELD_SLACK = 3

  const demo = (page: Page, title: string): Locator => page.getByRole('figure', {name: title, exact: true})

  const status = (figure: Locator): Locator => figure.getByText(STATUS)

  const clock = (figure: Locator): Locator => figure.getByText(CLOCK)

  const speed = (figure: Locator, showing: string): Locator =>
    figure.getByRole('button', {name: `Playback speed, ${showing}x`})

  const control = (figure: Locator, name: string): Locator => figure.getByRole('button', {name})

  const newTabInTheSameWindow = (page: Page): Promise<Page> => page.context().newPage()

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

  const atSecond = (seconds: number): string => `00:${String(seconds).padStart(2, '0')}`

  const readSeconds = async (figure: Locator): Promise<number> => {
    const shown = await clock(figure).textContent()
    return Number((shown ?? '').slice(-2))
  }

  const stillAt = (figure: Locator, seconds: number): Promise<void> => {
    const allowed = Array.from({length: HELD_SLACK + 1}, (_, step) => atSecond(seconds + step))
    return expect(clock(figure)).toHaveText(new RegExp(`^(?:${allowed.join('|')})$`))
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

  test('a hidden tab holds the demo where the reader left it', async ({page}) => {
    await page.goto(PLAYGROUND, {waitUntil: 'domcontentloaded'})
    const watched = demo(page, WATCHED)
    await onScreen(watched)
    const left = await readSeconds(watched)
    const front = await newTabInTheSameWindow(page)
    await front.bringToFront()
    await front.goto(page.url(), {waitUntil: 'domcontentloaded'})
    const counting = demo(front, WATCHED)
    await counting.scrollIntoViewIfNeeded()
    await plays(counting)
    await speed(counting, '1').click()
    await speed(counting, '2').click()
    await expect(clock(counting)).not.toHaveText(ZERO)
    await expect(clock(counting)).toHaveText(HALFWAY)
    await expect(clock(counting)).toHaveText(TWELVE_SECONDS)
    await stillAt(watched, left)
    await front.close()
  })
})
