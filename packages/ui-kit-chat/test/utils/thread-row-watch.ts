export type RowViewFrame = {
  at: number
  rowsInView: number
  rowsKnown: number
  spacerHeight: number
}

export type ThreadRowWatch = {
  frames: () => readonly RowViewFrame[]
  framesWithNothingInView: () => readonly RowViewFrame[]
  longestStretchWithNothingInView: () => number
  stop: () => void
}

export function watchThreadRows(viewport: Element): ThreadRowWatch {
  const inView = new Map<Element, boolean>()
  const frames: RowViewFrame[] = []
  const spacer = viewport.querySelector('[data-thread-list]')
  const seen = {spacerHeight: 0}

  const record = (at: number): void => {
    if (inView.size === 0) return
    frames.push({
      at,
      rowsInView: [...inView.values()].filter(Boolean).length,
      rowsKnown: inView.size,
      spacerHeight: seen.spacerHeight,
    })
  }

  const rows = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) inView.set(entry.target, entry.isIntersecting)
      record(entries.at(-1)?.time ?? performance.now())
    },
    {root: viewport},
  )

  const spacerSize = new ResizeObserver((entries) => {
    const entry = entries.at(-1)
    if (!entry) return
    seen.spacerHeight = entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height
    record(performance.now())
  })

  const forget = (node: Node): void => {
    if (!(node instanceof Element)) return
    rows.unobserve(node)
    inView.delete(node)
  }

  const membership = new MutationObserver((records) => {
    for (const change of records) {
      for (const node of change.removedNodes) forget(node)
      for (const node of change.addedNodes) if (node instanceof Element) rows.observe(node)
    }
  })

  if (spacer) {
    for (const row of spacer.querySelectorAll('[data-index]')) rows.observe(row)
    membership.observe(spacer, {childList: true})
    spacerSize.observe(spacer)
  }

  return {
    frames: () => frames,
    framesWithNothingInView: () => frames.filter((frame) => frame.rowsInView === 0),
    longestStretchWithNothingInView: () =>
      frames.reduce(
        (stretch, frame) => {
          const running = frame.rowsInView === 0 ? stretch.running + 1 : 0
          return {running, longest: Math.max(stretch.longest, running)}
        },
        {running: 0, longest: 0},
      ).longest,
    stop: () => {
      rows.disconnect()
      spacerSize.disconnect()
      membership.disconnect()
    },
  }
}
