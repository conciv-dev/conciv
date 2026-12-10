type PostRenderOptions = {onPostRender?: (node: HTMLElement, ...rest: never[]) => unknown}

function codeColumnLabel(code: Element): string {
  if (code.hasAttribute('data-deletions')) return 'Removed lines'
  if (code.hasAttribute('data-additions')) return 'Added lines'
  if (code.hasAttribute('data-unified')) return 'Changed lines'
  return 'Code'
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
  const observer = new ResizeObserver(recheckResizedColumns)
  return {
    ...options,
    onPostRender: (node: HTMLElement, ...rest: never[]) => {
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
