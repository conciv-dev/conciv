import {log} from '@internal/log'
import {preloadHighlighter, type HighlighterTypes} from '@pierre/diffs'

type OnHighlights = {preferredHighlighter: 'highlights'}

export function withHighlights<Options extends {preferredHighlighter?: HighlighterTypes}>(
  options: Options | undefined,
): (Options & OnHighlights) | OnHighlights {
  return {...options, preferredHighlighter: 'highlights'}
}

export function preloadCodeHighlighter(theme: string): void {
  void preloadHighlighter({themes: [theme], langs: [], preferredHighlighter: 'highlights'}).catch((error: unknown) =>
    log.warn('could not preload the code highlighter', {action: 'code highlighter', cause: error}),
  )
}
