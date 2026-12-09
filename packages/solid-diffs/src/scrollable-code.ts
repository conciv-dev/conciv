type PostRenderOptions = {onPostRender?: (node: HTMLElement, ...rest: never[]) => unknown}

const CODE_COLUMN_LABELS = [
  ['data-deletions', 'Removed lines'],
  ['data-additions', 'Added lines'],
  ['data-unified', 'Changed lines'],
] as const

function codeColumnLabel(code: Element): string {
  return CODE_COLUMN_LABELS.find(([attribute]) => code.hasAttribute(attribute))?.[1] ?? 'Code'
}

const SCROLLING_OVERFLOW: readonly string[] = ['auto', 'scroll']

function overflows(code: Element): boolean {
  const style = getComputedStyle(code)
  const scrollsX = SCROLLING_OVERFLOW.includes(style.overflowX) && code.scrollWidth > code.clientWidth
  const scrollsY = SCROLLING_OVERFLOW.includes(style.overflowY) && code.scrollHeight > code.clientHeight
  return scrollsX || scrollsY
}

function applyOverflowFocus(code: Element): void {
  if (overflows(code)) {
    code.setAttribute('tabindex', '0')
    code.setAttribute('role', 'group')
    code.setAttribute('aria-label', codeColumnLabel(code))
    return
  }
  code.removeAttribute('tabindex')
  code.removeAttribute('role')
  code.removeAttribute('aria-label')
}

function recheckResizedColumns(entries: ResizeObserverEntry[]): void {
  for (const entry of entries) {
    const code = entry.target.closest('code[data-code]')
    if (code) applyOverflowFocus(code)
  }
}

export function withScrollableCode<Options extends PostRenderOptions>(options: Options): Options {
  let observer: ResizeObserver | undefined
  return {
    ...options,
    onPostRender: (node: HTMLElement, ...rest: never[]) => {
      observer ??= new ResizeObserver(recheckResizedColumns)
      observer.disconnect()
      for (const code of node.shadowRoot?.querySelectorAll('code[data-code]') ?? []) {
        applyOverflowFocus(code)
        observer.observe(code)
        for (const child of code.children) observer.observe(child)
      }
      return options.onPostRender?.(node, ...rest)
    },
  }
}
