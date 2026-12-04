import type {Rule} from 'unocss'

const LINE_SLACK = '(1lh - 1cap) / 2'

export const opticalRules: Rule[] = [
  [
    /^pad-optical-(\d+(?:\.\d+)?)$/,
    ([, step]) => ({
      '--optical-py': `calc(var(--spacing) * ${step})`,
      '--optical-px': `calc(var(--optical-py) + ${LINE_SLACK})`,
      'padding-block': 'var(--optical-py)',
      'padding-inline': 'var(--optical-px)',
      gap: 'var(--optical-px)',
    }),
  ],
  [
    'icon-line',
    {width: '1lh', height: '1lh', 'margin-inline': 'calc(var(--optical-py, 0px) - var(--optical-px, 0px))'},
  ],
  ['text-cap-box', {'text-box': 'trim-both cap alphabetic'}],
]
