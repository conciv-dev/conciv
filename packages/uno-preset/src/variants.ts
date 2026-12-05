import type {VariantObject} from 'unocss'

const IN_THREAD = 'in-thread:'

export const inThread: VariantObject = {
  name: 'in-thread',
  match: (matcher) =>
    matcher.startsWith(IN_THREAD)
      ? {matcher: matcher.slice(IN_THREAD.length), selector: (selector) => `[data-thread-list] ${selector}`}
      : undefined,
}
