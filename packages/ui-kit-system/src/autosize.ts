export type TextAreaMetrics = {rowHeight: number; padding: number; border: number; borderBox: boolean}

export type TextAreaFit = {height: number; overflowY: 'auto' | 'hidden'; rows: number}

const CLONE_STYLE = [
  'border-bottom-width',
  'border-left-width',
  'border-right-width',
  'border-top-width',
  'box-sizing',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'letter-spacing',
  'line-height',
  'padding-bottom',
  'padding-left',
  'padding-right',
  'padding-top',
  'scrollbar-gutter',
  'tab-size',
  'text-indent',
  'text-rendering',
  'text-transform',
  'width',
  'word-break',
  'word-spacing',
]

const HIDDEN_STYLE: [string, string][] = [
  ['min-height', '0'],
  ['max-height', 'none'],
  ['height', '0'],
  ['visibility', 'hidden'],
  ['overflow', 'hidden'],
  ['position', 'absolute'],
  ['z-index', '-1000'],
  ['top', '0'],
  ['right', '0'],
  ['display', 'block'],
  ['transition', 'none'],
]

const CLONE_MARK = 'data-autosize-clone'

function findClone(): HTMLTextAreaElement {
  const existing = document.body.querySelector(`:scope > textarea[${CLONE_MARK}]`)
  if (existing instanceof HTMLTextAreaElement) return existing
  const created = document.createElement('textarea')
  created.setAttribute(CLONE_MARK, '')
  return created
}

function hiddenClone(styles: CSSStyleDeclaration): HTMLTextAreaElement {
  const node = findClone()
  node.setAttribute('tabindex', '-1')
  node.setAttribute('aria-hidden', 'true')
  for (const name of CLONE_STYLE) node.style.setProperty(name, styles.getPropertyValue(name))
  for (const [name, value] of HIDDEN_STYLE) node.style.setProperty(name, value, 'important')
  if (!node.isConnected) document.body.appendChild(node)
  return node
}

function px(styles: CSSStyleDeclaration, name: string): number {
  return Number.parseFloat(styles.getPropertyValue(name)) || 0
}

export function measureTextArea(el: HTMLTextAreaElement): TextAreaMetrics {
  const styles = getComputedStyle(el)
  const padding = px(styles, 'padding-top') + px(styles, 'padding-bottom')
  const border = px(styles, 'border-top-width') + px(styles, 'border-bottom-width')
  const node = hiddenClone(styles)
  node.value = 'x'
  return {rowHeight: node.scrollHeight - padding, padding, border, borderBox: styles.boxSizing === 'border-box'}
}

export function fitHeight(
  scrollHeight: number,
  metrics: TextAreaMetrics,
  minRows: number,
  maxRows: number,
): TextAreaFit {
  const box = metrics.borderBox ? metrics.padding + metrics.border : 0
  const content = metrics.borderBox ? scrollHeight + metrics.border : scrollHeight - metrics.padding
  const min = metrics.rowHeight * minRows + box
  const max = metrics.rowHeight * maxRows + box
  const height = Math.max(min, Math.min(content, max))
  const rows = metrics.rowHeight > 0 ? Math.round((height - box) / metrics.rowHeight) : minRows
  return {height, overflowY: content > max ? 'auto' : 'hidden', rows}
}

export function applyAutosize(el: HTMLTextAreaElement, minRows: number, maxRows: number): TextAreaFit {
  el.style.height = 'auto'
  const fit = fitHeight(el.scrollHeight, measureTextArea(el), minRows, maxRows)
  el.style.height = `${fit.height}px`
  el.style.overflowY = fit.overflowY
  el.dataset.fit = el.scrollHeight > el.clientHeight ? 'capped' : 'content'
  el.dataset.rows = String(fit.rows)
  return fit
}
