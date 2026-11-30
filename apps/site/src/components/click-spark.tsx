import {m, useReducedMotion} from 'motion/react'
import {useState, type MouseEvent, type ReactNode} from 'react'

const SPARK_ANGLES = [0, 60, 120, 180, 240, 300]
const SPARK_TRANSITION = {duration: 0.42, ease: (progress: number) => progress * (2 - progress)}

type Burst = {at: number; x: number; y: number}

function SparkBurst({burst, onDone}: {burst: Burst; onDone: () => void}) {
  return (
    <g transform={`translate(${burst.x} ${burst.y})`}>
      {SPARK_ANGLES.map((angle, index) => (
        <g key={angle} transform={`rotate(${angle})`}>
          <m.line
            y1={0}
            y2={0}
            initial={{x1: 0, x2: 10}}
            animate={{x1: 18, x2: 18}}
            transition={SPARK_TRANSITION}
            onAnimationComplete={index === 0 ? onDone : undefined}
          />
        </g>
      ))}
    </g>
  )
}

export function ClickSpark({children}: {children: ReactNode}) {
  const reduced = useReducedMotion()
  const [bursts, setBursts] = useState<Burst[]>([])

  const spark = (event: MouseEvent<HTMLDivElement>) => {
    if (reduced === true) return
    const box = event.currentTarget.getBoundingClientRect()
    const burst = {at: event.timeStamp, x: event.clientX - box.left, y: event.clientY - box.top}
    setBursts((current) => [...current, burst])
  }

  return (
    <div className="relative size-full" onClick={spark}>
      <svg
        aria-hidden
        className="pointer-events-none absolute inset-0 z-60 size-full overflow-visible stroke-primary stroke-2"
      >
        {bursts.map((burst) => (
          <SparkBurst
            key={burst.at}
            burst={burst}
            onDone={() => setBursts((current) => current.filter((entry) => entry !== burst))}
          />
        ))}
      </svg>
      {children}
    </div>
  )
}
