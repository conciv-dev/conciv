import {useRef, type MouseEvent, type ReactNode, type RefObject} from 'react'

type ClickSparkProps = {
  sparkColor: string
  sparkRadius: number
  sparkCount: number
  duration: number
  children: ReactNode
}

const SPARK_SIZE = 10

function readColor(canvas: HTMLCanvasElement, color: string): string {
  const variable = /^var\((--[\w-]+)\)$/.exec(color)?.[1]
  return variable === undefined ? color : getComputedStyle(canvas).getPropertyValue(variable).trim()
}

function fitCanvas(canvas: HTMLCanvasElement) {
  const {width, height} = canvas.getBoundingClientRect()
  if (canvas.width !== Math.floor(width)) canvas.width = width
  if (canvas.height !== Math.floor(height)) canvas.height = height
}

type Look = {
  color: string
  sparkRadius: number
  sparkCount: number
  duration: number
}

type Burst = {x: number; y: number; start: number; look: Look}

function drawBursts(bursts: RefObject<Burst[]>, canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) {
  const now = performance.now()
  context.clearRect(0, 0, canvas.width, canvas.height)
  bursts.current = bursts.current.filter((burst) => now - burst.start < burst.look.duration)
  context.lineWidth = 2
  for (const burst of bursts.current) {
    const {color, sparkRadius, sparkCount, duration} = burst.look
    context.strokeStyle = color
    const progress = (now - burst.start) / duration
    const eased = progress * (2 - progress)
    const distance = eased * sparkRadius
    const length = SPARK_SIZE * (1 - eased)
    for (let index = 0; index < sparkCount; index++) {
      const angle = (2 * Math.PI * index) / sparkCount
      context.beginPath()
      context.moveTo(burst.x + distance * Math.cos(angle), burst.y + distance * Math.sin(angle))
      context.lineTo(burst.x + (distance + length) * Math.cos(angle), burst.y + (distance + length) * Math.sin(angle))
      context.stroke()
    }
  }
  if (bursts.current.length > 0) requestAnimationFrame(() => drawBursts(bursts, canvas, context))
}

export default function ClickSpark({sparkColor, sparkRadius, sparkCount, duration, children}: ClickSparkProps) {
  const bursts = useRef<Burst[]>([])

  const spark = (event: MouseEvent<HTMLDivElement>) => {
    const canvas = event.currentTarget.querySelector(':scope > canvas')
    if (!(canvas instanceof HTMLCanvasElement)) return
    const context = canvas.getContext('2d')
    if (!context) return
    fitCanvas(canvas)
    const {left, top} = canvas.getBoundingClientRect()
    const idle = bursts.current.length === 0
    const look = {color: readColor(canvas, sparkColor), sparkRadius, sparkCount, duration}
    bursts.current.push({x: event.clientX - left, y: event.clientY - top, start: performance.now(), look})
    if (idle) requestAnimationFrame(() => drawBursts(bursts, canvas, context))
  }

  return (
    <div className="relative size-full" onClick={spark}>
      <canvas className="pointer-events-none absolute inset-0 z-60 size-full" />
      {children}
    </div>
  )
}
