import type {ReactNode} from 'react'

export const STAGE_WIDTH = 1040

export const STAGE_HEIGHT = 640

function fitStage(element: HTMLDivElement | null) {
  if (element === null) return
  const observer = new ResizeObserver(([entry]) => {
    const width = entry?.contentRect.width ?? STAGE_WIDTH
    element.style.setProperty('--stage-scale', String(width / STAGE_WIDTH))
  })
  observer.observe(element)
  return () => observer.disconnect()
}

export function PlaygroundStage({children}: {children: ReactNode}) {
  return (
    <div ref={fitStage} className="relative aspect-[1040/640] w-full overflow-hidden">
      <div
        className="@container absolute top-0 left-0 origin-top-left scale-(--stage-scale)"
        style={{width: STAGE_WIDTH, height: STAGE_HEIGHT}}
      >
        {children}
      </div>
    </div>
  )
}
