import {log} from 'evlog'
import {preloadHighlighter, type HighlighterTypes} from '@pierre/diffs'

type OnHighlights = {preferredHighlighter: 'highlights'}

export function withHighlights<Options extends {preferredHighlighter?: HighlighterTypes}>(
  options: Options | undefined,
): (Options & OnHighlights) | OnHighlights {
  return {...options, preferredHighlighter: 'highlights'}
}

export function preloadCodeHighlighter(theme: string): void {
  void preloadHighlighter({themes: [theme], langs: [], preferredHighlighter: 'highlights'}).catch((error: unknown) =>
    log.warn({action: 'code highlighter', message: 'could not preload the code highlighter', error}),
  )
}
