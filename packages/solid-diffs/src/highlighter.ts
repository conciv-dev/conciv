import {preloadHighlighter, type HighlighterTypes} from '@pierre/diffs'

type OnHighlights = {preferredHighlighter: 'highlights'}

export function withHighlights<Options extends {preferredHighlighter?: HighlighterTypes}>(
  options: Options | undefined,
): (Options & OnHighlights) | OnHighlights {
  return {...options, preferredHighlighter: 'highlights'}
}

export function preloadCodeHighlighter(theme: string): Promise<void> {
  return preloadHighlighter({themes: [theme], langs: [], preferredHighlighter: 'highlights'})
}
