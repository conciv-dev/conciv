import type {Rule} from 'unocss'

const STEP_REM = 0.25

function steps(count: string): string {
  return `${Number(count) * STEP_REM}rem`
}

export const codeSurfaceRules: Rule[] = [
  ['shiki-paintless', {'--shiki-background': 'transparent'}],
  ['diffs-overflow-clip', {'--diffs-overflow-override': 'clip'}],
  [/^diffs-line-(\d+(?:\.\d+)?)$/, ([, count = '0']) => ({'--diffs-line-height': steps(count)})],
  [
    /^diffs-gap-(\d+(?:\.\d+)?)$/,
    ([, count = '0']) => ({'--diffs-gap-block': steps(count), '--diffs-gap-inline': steps(count)}),
  ],
  [/^diffs-gap-block-(\d+(?:\.\d+)?)$/, ([, count = '0']) => ({'--diffs-gap-block': steps(count)})],
  [/^clamp-fade-from-chat-([a-z\d-]+)$/, ([, color = '']) => ({'--clamp-fade-from': `var(--chat-${color})`})],
  [/^max-h-headed-(\d+)lh$/, ([, lines = '0']) => ({'max-height': `calc(2.5rem + ${lines}lh)`})],
]
