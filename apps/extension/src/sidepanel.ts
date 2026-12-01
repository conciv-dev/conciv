import {readHostKey} from './match-pattern.js'

function findPageTab(tabs: chrome.tabs.Tab[]): chrome.tabs.Tab | undefined {
  return tabs.find((tab) => /^https?:/.test(tab.url ?? ''))
}

async function allowActiveSite(): Promise<string> {
  const tab = findPageTab(await chrome.tabs.query({active: true}))
  if (tab?.url === undefined) return 'Open a website, then choose Allow this site again.'
  const origin = new URL(tab.url).origin
  const granted = await chrome.permissions.request({origins: [`${origin}/*`]})
  return granted ? `conciv can now change ${readHostKey(`${origin}/*`)}.` : 'Access was not granted.'
}

function mount(root: HTMLElement): void {
  const heading = document.createElement('h1')
  heading.textContent = 'conciv'
  const status = document.createElement('p')
  status.setAttribute('role', 'status')
  status.textContent = 'conciv is off on this site until you allow it.'
  const allow = document.createElement('button')
  allow.type = 'button'
  allow.textContent = 'Allow this site'
  allow.addEventListener('click', () => {
    void allowActiveSite().then((text) => {
      status.textContent = text
    })
  })
  root.replaceChildren(heading, status, allow)
}

mount(document.body)
