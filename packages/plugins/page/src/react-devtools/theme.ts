import type {BaseContext} from '@conciv/frontend-plugin-api'

const THEME_KEY = 'React::DevTools::theme'

export function showTheme(frame: HTMLIFrameElement, mode: 'light' | 'dark', log: BaseContext['log']): void {
  try {
    localStorage.setItem(THEME_KEY, JSON.stringify(mode))
  } catch (error) {
    log.warn({message: 'the react devtools theme could not be stored', action: 'page', cause: error})
  }
  frame.contentWindow?.dispatchEvent(new Event(THEME_KEY))
}
