import type {StaticShortcutMap, VariantObject} from 'unocss'

const TOOLTIP_GLIDE = '320ms_var(--tooltip-glide-ease)'

function selectorVariant(name: string, suffix: string): VariantObject {
  const prefix = `${name}:`
  return {
    name,
    match: (matcher) =>
      matcher.startsWith(prefix)
        ? {matcher: matcher.slice(prefix.length), selector: (selector) => `${selector}${suffix}`}
        : undefined,
  }
}

function followsPartVariant(name: string, part: string): VariantObject {
  const prefix = `${name}:`
  return {
    name,
    match: (matcher) =>
      matcher.startsWith(prefix)
        ? {matcher: matcher.slice(prefix.length), selector: (selector) => `[data-part=${part}] + ${selector}`}
        : undefined,
  }
}

export const controlVariants: VariantObject[] = [
  followsPartVariant('after-grabber', 'grabber'),
  followsPartVariant('after-header', 'header'),
  selectorVariant('child-grabber', ' > [data-part=grabber]'),
  selectorVariant('is-hidden', '[hidden]'),
  selectorVariant('has-readonly', ':has([readonly])'),
  selectorVariant('has-field-focus', ':has(:is(input, textarea):focus-visible)'),
  selectorVariant('has-field-disabled', ':has(:is(input, textarea):disabled)'),
  selectorVariant(
    'hover-editable',
    ':hover:not(:focus-visible, :disabled, [readonly], [aria-invalid="true"], :has(:is(input, textarea):is(:focus-visible, :disabled, [readonly]), [aria-invalid="true"]))',
  ),
]

export const controls = {
  'margin-reset': 'm-0',
  'baseline-centre': "before:content-['\\200b'] before:w-0 before:self-center before:text-chat-md before:leading-snug",
  'font-inherit-all': 'font-inherit text-size-inherit fw-inherit leading-inherit',
  'press-scale': 'active:not-disabled:[transform:scale(0.97)]',
  'trans-press':
    '[transition:background-color_120ms_var(--chat-ease),border-color_120ms_var(--chat-ease),color_120ms_var(--chat-ease),opacity_120ms_var(--chat-ease),transform_160ms_var(--chat-ease)] motion-reduce:[transition-property:background-color,border-color,color,opacity]',
  'grid-icon-body': 'grid grid-cols-[auto_minmax(0,1fr)] [&>:not([data-part=icon])]:col-start-2',
  'trans-op': '[transition:opacity_150ms_var(--chat-ease)]',
  'trans-op-scale': '[transition:opacity_150ms_var(--chat-ease),scale_150ms_var(--chat-ease)]',
  'trans-tf-expo': '[transition:transform_var(--chat-duration-fast)_var(--chat-ease-expo)]',
  'trans-visibility-out': '[transition:visibility_0s_linear_150ms]',
  'trans-switch': '[transition:background-color_320ms_ease,border-color_320ms_ease] motion-reduce:duration-1',
  'trans-switch-thumb': '[transition:background-color_320ms_ease] motion-reduce:duration-1',
  'trans-toast':
    '[transition:translate_400ms_var(--chat-ease),scale_400ms_var(--chat-ease),opacity_240ms_var(--chat-ease),height_400ms_var(--chat-ease)]',
  'indicator-slide':
    '[--transition-timing-function:var(--chat-ease-expo)] [--transition-duration:240ms] motion-reduce:[--transition-duration:0ms]',
  'indicator-slide-fast':
    '[--transition-timing-function:var(--chat-ease-expo)] [--transition-duration:200ms] motion-reduce:[--transition-duration:0.01ms]',
  'drop-shadow-panel': '[filter:drop-shadow(0_0_1px_var(--chat-surface))]',
  'underline-line': '[box-shadow:inset_0_-0.125rem_0_var(--chat-border-control)]',
  'underline-accent': '[box-shadow:inset_0_-0.125rem_0_var(--chat-accent)]',
  'ring-danger': 'ring-3 ring-error-soft',
  'kbd-face': 'color-muted bg-active [box-shadow:inset_0_-1px_0_var(--chat-fill-strong)]',
  'shadow-tooltip': 'shadow-sm',
  'tooltip-arrow': '[--arrow-size:8px] [--arrow-background:var(--chat-surface)] *:rounded-xs',
  'tooltip-box': [
    'relative flex items-center rounded-lg bg-base color-base pad-optical-2 shadow-tooltip origin-trigger',
    'text-chat-base font-chat font-medium leading-tight tracking-chat-tight',
    'tooltip-size tooltip-lean focus-visible:outline-none',
  ],
  'tooltip-glide': [
    `[transition:transform_${TOOLTIP_GLIDE}]`,
    `[&_[data-part=content]]:[transition:width_${TOOLTIP_GLIDE},height_${TOOLTIP_GLIDE}]`,
    `[&_[data-part=arrow]]:[transition:left_${TOOLTIP_GLIDE},top_${TOOLTIP_GLIDE}]`,
  ],
  'tooltip-size': 'box-content w-[var(--tooltip-width)] h-[var(--tooltip-height)]',
  'tooltip-lean': '[rotate:var(--tooltip-lean)]',
  'tooltip-fuse': [
    'fixed top-0 left-0 invisible data-placed:visible [transform:translate3d(var(--x),var(--y),0)]',
    'w-[var(--reference-width)] h-0.5 px-1',
    'data-vertical:(w-0.5 h-[var(--reference-height)] px-0 py-1)',
    '*:(block size-full rounded-full bg-primary origin-top-left)',
  ],
  'tooltip-layer': 'flex shrink-0 items-center justify-center',
  'origin-trigger': 'origin-[var(--transform-origin)]',
  'max-w-viewport': 'max-w-[calc(100vw-2rem)]',
  'max-h-viewport': 'max-h-[calc(100dvh-2rem)]',
  'max-h-viewport-loose': 'max-h-[calc(100dvh-8rem)]',
  'w-dialog-lg': 'w-[min(34rem,calc(100vw-2rem))]',
  'drawer-indent':
    'transition-[transform,border-radius] [transition-duration:calc(400ms*(1-clamp(0,calc(var(--drawer-swipe-progress,0)*100000),1))),calc(250ms*(1-clamp(0,calc(var(--drawer-swipe-progress,0)*100000),1)))] data-[active]:[transform:scale(calc(0.97+(0.03*var(--drawer-swipe-progress,0))))_translateY(calc(0.5rem*(1-var(--drawer-swipe-progress,0))))] data-[active]:[border-start-start-radius:calc(var(--chat-radius-surface-lg)*(1-var(--drawer-swipe-progress,0)))] data-[active]:[border-start-end-radius:calc(var(--chat-radius-surface-lg)*(1-var(--drawer-swipe-progress,0)))]',
  'w-dialog-xl': 'w-[min(75rem,calc(100vw-2rem))]',
  'pad-drawer-translate': '[padding-block-end:max(0px,var(--drawer-translate-y))]',
  'grid-cols-label-value': 'grid-cols-[auto_minmax(0,1fr)]',
  'grid-rows-label-value': 'grid-rows-[auto_auto]',
} satisfies StaticShortcutMap
