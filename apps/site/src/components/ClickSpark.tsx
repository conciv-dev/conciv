import {useRef, type MouseEvent, type ReactNode, type RefObject} from 'react'

type ClickSparkProps = {
  sparkColor: string
  sparkRadius: number
  sparkCount: number
  duration: number
  children: ReactNode
}

type Burst = {x: number; y: number; start: number}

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
  context: CanvasRenderingContext2D
  color: string
  sparkRadius: number
  sparkCount: number
  duration: number
}

function drawBursts(bursts: RefObject<Burst[]>, canvas: HTMLCanvasElement, look: Look) {
  const {context, color, sparkRadius, sparkCount, duration} = look
  const now = performance.now()
  context.clearRect(0, 0, canvas.width, canvas.height)
  bursts.current = bursts.current.filter((burst) => now - burst.start < duration)
  context.strokeStyle = color
  context.lineWidth = 2
  for (const burst of bursts.current) {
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
  if (bursts.current.length > 0) requestAnimationFrame(() => drawBursts(bursts, canvas, look))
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
    bursts.current.push({x: event.clientX - left, y: event.clientY - top, start: performance.now()})
    const look = {context, color: readColor(canvas, sparkColor), sparkRadius, sparkCount, duration}
    if (idle) requestAnimationFrame(() => drawBursts(bursts, canvas, look))
  }

  return (
    <div className="relative size-full" onClick={spark}>
      <canvas className="pointer-events-none absolute inset-0 z-60" />
      {children}
    </div>
  )
}
