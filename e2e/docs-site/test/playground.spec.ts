import {expect, type FrameLocator, type Locator, type Page, test} from '@playwright/test'

test.describe('the docs playground follows the reader', () => {
  const PLAYGROUND = '/docs/playground'
  const WATCHED = 'A first session'
  const QUEUE = 'Send, then queue the next message'
  const POINT = 'Point at an element and change it'
  const ALLOW = 'Allow a change once'
  const TESTS = 'Run the tests live'
  const AWAY = 'Ask the dev server about a build error'
  const SECOND_TURN = 'Turn 2 / 2'
  const STATUS = /^(?:Waiting|Ready|Playing|Paused|Done)$/
  const RUNNING = /^(?:Playing|Done)$/
  const FAILING_SECTION = '1 failing test'
  const FAILING_TEST = 'the counter starts at five'

  const demo = (page: Page, title: string): Locator => page.getByRole('figure', {name: title, exact: true})

  const status = (figure: Locator): Locator => figure.getByText(STATUS)

  const panel = (figure: Locator): Locator => figure.locator('iframe')

  const appPane = (figure: Locator): FrameLocator => panel(figure).contentFrame()

  const speed = (figure: Locator, showing: string): Locator =>
    figure.getByRole('button', {name: `Playback speed, ${showing}x`})

  const control = (figure: Locator, name: string): Locator => figure.getByRole('button', {name})

  const reads = (figure: Locator, word: string): Promise<void> => expect(status(figure)).toHaveText(word)

  const mounted = (figure: Locator): Promise<void> => expect(status(figure)).not.toHaveText('Waiting')

  const settles = (figure: Locator): Promise<void> => expect(status(figure)).toHaveText('Done')

  const fastest = async (figure: Locator): Promise<void> => {
    await speed(figure, '1').click()
    await speed(figure, '2').click()
  }

  const plays = async (figure: Locator): Promise<void> => {
    await mounted(figure)
    await reads(figure, 'Playing')
  }

  const onScreen = async (figure: Locator): Promise<void> => {
    await figure.scrollIntoViewIfNeeded()
    await plays(figure)
  }

  test.describe('a reader who lets the demos play', () => {
    test.use({reducedMotion: 'no-preference'})

    test('a demo the reader comes back to is the one they left', async ({page}) => {
      await page.goto(PLAYGROUND, {waitUntil: 'domcontentloaded'})
      const watched = demo(page, WATCHED)
      await onScreen(watched)
      await expect(watched.getByText(SECOND_TURN)).toBeVisible()
      await speed(watched, '1').click()
      await demo(page, AWAY).scrollIntoViewIfNeeded()
      await expect(panel(watched)).toBeAttached()
      await watched.scrollIntoViewIfNeeded()
      await expect(panel(watched)).toBeAttached()
      await expect(watched.getByText(SECOND_TURN)).toBeVisible()
      await expect(status(watched)).toHaveText(RUNNING)
      await expect(speed(watched, '2')).toBeVisible()
    })

    test('a paused demo the reader scrolls away from is still paused and still theirs', async ({page}) => {
      await page.goto(PLAYGROUND, {waitUntil: 'domcontentloaded'})
      const watched = demo(page, WATCHED)
      await onScreen(watched)
      await control(watched, 'Pause animation').click()
      await reads(watched, 'Paused')
      await demo(page, AWAY).scrollIntoViewIfNeeded()
      await watched.scrollIntoViewIfNeeded()
      await reads(watched, 'Paused')
      await expect(panel(watched)).toBeAttached()
      await control(watched, 'Play animation').click()
      await plays(watched)
      await expect(control(watched, 'Restart animation')).toBeEnabled()
    })

    test('every demo the reader settles on plays its script, not just its status', async ({page}) => {
      await page.goto(PLAYGROUND, {waitUntil: 'domcontentloaded'})
      const changed: Readonly<Record<string, readonly ['button' | 'heading', string]>> = {
        [QUEUE]: ['button', 'Clicks 0'],
        [POINT]: ['heading', 'Welcome'],
        [ALLOW]: ['button', 'Count is 5'],
      }
      for (const title of [...Object.keys(changed), TESTS]) {
        const figure = demo(page, title)
        await onScreen(figure)
        await fastest(figure)
      }
      for (const [title, [role, name]] of Object.entries(changed)) {
        const figure = demo(page, title)
        await settles(figure)
        await expect(appPane(figure).getByRole(role, {name, exact: true})).toBeVisible()
      }
      const tests = demo(page, TESTS)
      await settles(tests)
      const failing = appPane(tests).getByRole('region', {name: FAILING_SECTION})
      await expect(failing.getByText(FAILING_TEST, {exact: true})).toBeVisible()
    })
  })

  test.describe('a reader who asks for no motion', () => {
    test.use({reducedMotion: 'reduce'})

    test('gets a demo on its last frame instead of a performance', async ({page}) => {
      await page.goto(PLAYGROUND, {waitUntil: 'domcontentloaded'})
      const watched = demo(page, WATCHED)
      await watched.scrollIntoViewIfNeeded()
      await reads(watched, 'Done')
      await expect(watched.getByText(SECOND_TURN)).toBeVisible()
      await expect(panel(watched)).toBeAttached()
    })
  })
})
