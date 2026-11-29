import type {ReactNode} from 'react'

const WIDE = 958

const STACKED = 380

const STACK_BELOW_REM = 42

function fitStage(element: HTMLDivElement | null) {
  if (element === null) return
  const root = element.ownerDocument.documentElement
  const observer = new ResizeObserver(([entry]) => {
    const width = entry?.contentRect.width ?? WIDE
    const stackBelow = STACK_BELOW_REM * Number.parseFloat(getComputedStyle(root).fontSize)
    element.style.setProperty('--stage-scale', String(width / (width < stackBelow ? STACKED : WIDE)))
  })
  observer.observe(element)
  return () => observer.disconnect()
}

export function PlaygroundStage({children}: {children: ReactNode}) {
  return (
    <div ref={fitStage} className="@container w-full">
      <div className="relative aspect-[380/937] w-full overflow-hidden @2xl:aspect-[958/468]">
        <div className="absolute top-0 left-0 h-[937px] w-[380px] origin-top-left scale-[var(--stage-scale,calc(100cqw/380px))] @2xl:h-[468px] @2xl:w-[958px] @2xl:scale-[var(--stage-scale,calc(100cqw/958px))]">
          {children}
        </div>
      </div>
    </div>
  )
}
