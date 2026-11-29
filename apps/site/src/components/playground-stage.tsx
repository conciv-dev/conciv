import type {ReactNode} from 'react'

const WIDE = {width: 958, height: 468}

const STACKED = {width: 380, height: 937}

const STACK_BELOW = 640

function fitStage(element: HTMLDivElement | null) {
  if (element === null) return
  const observer = new ResizeObserver(([entry]) => {
    const width = entry?.contentRect.width ?? WIDE.width
    const stage = width < STACK_BELOW ? STACKED : WIDE
    element.style.setProperty('--stage-width', `${stage.width}px`)
    element.style.setProperty('--stage-height', `${stage.height}px`)
    element.style.setProperty('--stage-scale', String(width / stage.width))
    element.style.aspectRatio = `${stage.width} / ${stage.height}`
  })
  observer.observe(element)
  return () => observer.disconnect()
}

export function PlaygroundStage({children}: {children: ReactNode}) {
  return (
    <div ref={fitStage} className="relative aspect-[958/468] w-full overflow-hidden">
      <div className="absolute top-0 left-0 h-(--stage-height,468px) w-(--stage-width,958px) origin-top-left scale-(--stage-scale)">
        {children}
      </div>
    </div>
  )
}
