import {m, useAnimationFrame, useInView, useMotionValue, wrap} from 'motion/react'
import {useReducedMotion} from '@/lib/use-reduced-motion'
import {useRef, useState, type CSSProperties, type ReactNode} from 'react'

export type LogoItem = {
  node: ReactNode
  href: string
  title: string
  ariaLabel: string
}

type LogoLoopProps = {
  logos: LogoItem[]
  speed: number
  logoHeight: number
  gap: number
  fadeOutColor: string
  ariaLabel: string
  className?: string
}

const MIN_COPIES = 2
const COPY_HEADROOM = 2

const fade = 'pointer-events-none absolute inset-y-0 z-10 w-[clamp(24px,8%,120px)]'

export function LogoLoop({logos, speed, logoHeight, gap, fadeOutColor, ariaLabel, className}: LogoLoopProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const sequenceRef = useRef<HTMLUListElement>(null)
  const hovered = useRef(false)
  const [copies, setCopies] = useState(MIN_COPIES)
  const inView = useInView(containerRef)
  const reduced = useReducedMotion()
  const x = useMotionValue(0)

  useAnimationFrame((_, delta) => {
    const width = sequenceRef.current?.offsetWidth ?? 0
    if (!inView || reduced === true || hovered.current || width === 0) return
    x.set(wrap(-width, 0, x.get() - (speed * delta) / 1000))
  })

  const fitCopies = (container: HTMLDivElement) => {
    const count = () => {
      const width = sequenceRef.current?.offsetWidth ?? 0
      if (width > 0) setCopies(Math.max(MIN_COPIES, Math.ceil(container.clientWidth / width) + COPY_HEADROOM))
    }
    const observer = new ResizeObserver(count)
    observer.observe(container)
    if (sequenceRef.current) observer.observe(sequenceRef.current)
    return () => observer.disconnect()
  }

  return (
    <div
      ref={(container) => {
        containerRef.current = container
        if (container) return fitCopies(container)
      }}
      role="region"
      aria-label={ariaLabel}
      className={`group relative overflow-x-hidden ${className ?? ''}`}
      style={
        {
          width: '100%',
          '--logoloop-gap': `${gap}px`,
          '--logoloop-logoHeight': `${logoHeight}px`,
          '--logoloop-fadeColor': fadeOutColor,
        } as CSSProperties
      }
    >
      <div
        aria-hidden
        className={`${fade} left-0 bg-[linear-gradient(to_right,var(--logoloop-fadeColor)_0%,rgba(0,0,0,0)_100%)]`}
      />
      <div
        aria-hidden
        className={`${fade} right-0 bg-[linear-gradient(to_left,var(--logoloop-fadeColor)_0%,rgba(0,0,0,0)_100%)]`}
      />
      <m.div
        style={{x}}
        className="relative z-0 flex w-max flex-row select-none will-change-transform motion-reduce:transform-none"
        onMouseEnter={() => {
          hovered.current = true
        }}
        onMouseLeave={() => {
          hovered.current = false
        }}
      >
        {Array.from({length: copies}, (_, copy) => (
          <ul
            key={copy}
            ref={copy === 0 ? sequenceRef : undefined}
            role="list"
            aria-hidden={copy > 0}
            inert={copy > 0}
            className="flex items-center"
          >
            {logos.map((item) => (
              <li
                key={item.href}
                role="listitem"
                className="mr-(--logoloop-gap) flex-none text-(length:--logoloop-logoHeight) leading-none"
              >
                <a
                  href={item.href}
                  aria-label={item.ariaLabel}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center rounded no-underline transition-opacity duration-200 ease-linear hover:opacity-80 focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-current"
                >
                  <span className="inline-flex items-center motion-reduce:transition-none">{item.node}</span>
                </a>
              </li>
            ))}
          </ul>
        ))}
      </m.div>
    </div>
  )
}
