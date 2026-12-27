import {TABS_LIST_TOOLS} from '@conciv/errors'
import {defineErrorCatalog} from 'evlog'

export const viewportErrors = /* @__PURE__ */ defineErrorCatalog('viewport', {
  NO_RUNTIME: {
    message: 'The page is not running the viewport runtime',
    why: 'The tab loaded before the plugin was enabled, or its earliest code runs ahead of the injected runtime.',
    fix: 'Reload the tab so the page picks up the viewport runtime, then try again.',
  },
  SIZE_REFUSED: {
    message: 'That viewport size is outside what a device has',
    why: 'Each side must be a whole number of pixels between 200 and 4000.',
    fix: 'Ask for a size a real device has, such as 390×844 for a phone or 768×1024 for a tablet.',
  },
  APPLY_FAILED: {
    message: 'The page could not be shown at that viewport size',
    why: 'The frame was being applied when something in the page refused the change.',
    fix: 'Read the viewport line in the log for what the page reported, then try the size again.',
  },
  PAGE_CLOSED: {
    message: 'That page is no longer open',
    why: 'The browser tab the call names closed, or it navigated away, before the call reached the page.',
    fix: `Ask the user to open the page again, then list the tabs ${TABS_LIST_TOOLS} for the tab it is open in and try again.`,
  },
  PAGE: {
    message: 'The page answered the viewport operation with something unexpected',
    why: 'The operation reached the page, but its answer was not a viewport state.',
    fix: 'Reload the tab so the page runs the same build as the engine, then try again.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    viewport: typeof viewportErrors
  }
}
