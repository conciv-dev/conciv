import {chromium} from 'playwright'

const LINK = process.env.LINK
const browser = await chromium.launch({headless: true})
const page = await browser.newPage()
await page.goto(LINK, {waitUntil: 'load'})
await page.waitForTimeout(8000)
console.log('URL NOW:', page.url())
console.log('READY')
await page.waitForTimeout(25000)
await page.evaluate(() => {
  document.title = 'Fern shop'
  history.pushState({}, '', '/shelf?plant=fern&token=supersecret')
  dispatchEvent(new PopStateEvent('popstate'))
})
console.log('ROUTED')
await page.waitForTimeout(30000)
await browser.close()
