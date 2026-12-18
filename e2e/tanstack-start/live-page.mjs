import {chromium} from 'playwright'

const APP = process.env.APP_URL ?? 'http://localhost:3001/'

const browser = await chromium.launch({headless: true})
const page = await browser.newPage()
await page.goto(APP, {waitUntil: 'load'})
await page.waitForTimeout(5000)
console.log('WIDGET MOUNTED:', (await page.locator('[data-conciv-root]').count()) > 0)
console.log('READY')

await page.waitForTimeout(20000)
await page.evaluate(() => {
  document.title = 'Fern shop'
  history.pushState({}, '', '/?plant=fern&token=supersecret#tok=alsosecret')
  dispatchEvent(new PopStateEvent('popstate'))
})
console.log('ROUTE CHANGED')

await page.waitForTimeout(45000)
console.log('CLOSING')
await browser.close()
