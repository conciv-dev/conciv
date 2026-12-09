type PostRenderOptions = {onPostRender?: (node: HTMLElement, ...rest: never[]) => unknown}

const CODE_COLUMN_LABELS = [
  ['data-deletions', 'Removed lines'],
  ['data-additions', 'Added lines'],
  ['data-unified', 'Changed lines'],
] as const

function codeColumnLabel(code: Element): string {
  return CODE_COLUMN_LABELS.find(([attribute]) => code.hasAttribute(attribute))?.[1] ?? 'Code'
}

function overflows(code: Element): boolean {
  return code.scrollWidth > code.clientWidth || code.scrollHeight > code.clientHeight
}

function makeOverflowingCodeColumnsFocusable(node: HTMLElement): void {
  for (const code of node.shadowRoot?.querySelectorAll('code[data-code]') ?? []) {
    if (overflows(code)) {
      code.setAttribute('tabindex', '0')
      code.setAttribute('role', 'region')
      code.setAttribute('aria-label', codeColumnLabel(code))
    } else {
      code.removeAttribute('tabindex')
      code.removeAttribute('role')
      code.removeAttribute('aria-label')
    }
  }
}

export function withScrollableCode<Options extends PostRenderOptions>(options: Options): Options {
  return {
    ...options,
    onPostRender: (node: HTMLElement, ...rest: never[]) => {
      makeOverflowingCodeColumnsFocusable(node)
      return options.onPostRender?.(node, ...rest)
    },
  }
}
