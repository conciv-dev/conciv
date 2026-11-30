import {useCallback, useRef, type CSSProperties, type HTMLAttributes, type RefObject} from 'react'
import {useReducedMotion} from '@/lib/use-reduced-motion'

type Falloff = 'linear' | 'exponential' | 'gaussian'

type VariableProximityProps = HTMLAttributes<HTMLSpanElement> & {
  label: string
  fromFontVariationSettings: string
  toFontVariationSettings: string
  containerRef: RefObject<HTMLElement | null>
  radius?: number
  falloff?: Falloff
  className?: string
  style?: CSSProperties
}

const parseSettings = (value: string) =>
  new Map(
    value
      .split(',')
      .map((part) => part.trim())
      .map((part) => {
        const [name = '', axisValue = ''] = part.split(' ')
        return [name.replace(/['"]/g, ''), Number.parseFloat(axisValue)] as const
      }),
  )

const falloffValue = (kind: Falloff, distance: number, radius: number) => {
  const norm = Math.min(Math.max(1 - distance / radius, 0), 1)
  if (kind === 'exponential') return norm ** 2
  if (kind === 'gaussian') return Math.exp(-((distance / (radius / 2)) ** 2) / 2)
  return norm
}

function isInside(container: HTMLElement | null, target: EventTarget | null): boolean {
  return container === null || (target instanceof Node && container.contains(target))
}

export default function VariableProximity({
  label,
  fromFontVariationSettings,
  toFontVariationSettings,
  containerRef,
  radius = 50,
  falloff = 'linear',
  className,
  style,
  ...rest
}: VariableProximityProps) {
  const reduced = useReducedMotion()
  const pointer = useRef<{clientX: number; clientY: number} | null>(null)

  const followPointer = useCallback(
    (root: HTMLSpanElement) => {
      if (reduced) return
      const from = parseSettings(fromFontVariationSettings)
      const to = parseSettings(toFontVariationSettings)
      const axes = [...from.entries()].map(([axis, fromValue]) => ({
        axis,
        fromValue,
        toValue: to.get(axis) ?? fromValue,
      }))
      const letters = root.querySelectorAll<HTMLSpanElement>('[data-letter]')
      let frame = 0
      const update = () => {
        frame = 0
        if (!pointer.current) return
        const {clientX, clientY} = pointer.current
        for (const letter of letters) {
          const rect = letter.getBoundingClientRect()
          const distance = Math.hypot(clientX - (rect.left + rect.width / 2), clientY - (rect.top + rect.height / 2))
          if (distance >= radius) {
            letter.style.fontVariationSettings = fromFontVariationSettings
            continue
          }
          const strength = falloffValue(falloff, distance, radius)
          letter.style.fontVariationSettings = axes
            .map(({axis, fromValue, toValue}) => `'${axis}' ${fromValue + (toValue - fromValue) * strength}`)
            .join(', ')
        }
      }
      const onPointerMove = (event: PointerEvent) => {
        if (!isInside(containerRef.current, event.target)) return
        pointer.current = {clientX: event.clientX, clientY: event.clientY}
        if (!frame) frame = requestAnimationFrame(update)
      }
      document.addEventListener('pointermove', onPointerMove)
      if (pointer.current) frame = requestAnimationFrame(update)
      return () => {
        document.removeEventListener('pointermove', onPointerMove)
        if (frame) cancelAnimationFrame(frame)
      }
    },
    [reduced, fromFontVariationSettings, toFontVariationSettings, containerRef, radius, falloff],
  )

  const words = label.split(' ')
  let letterIndex = -1

  return (
    <span ref={followPointer} className={className} style={{display: 'inline', ...style}} {...rest}>
      {words.map((word, wordIndex) => (
        <span key={wordIndex} className="inline-block whitespace-nowrap">
          {[...word].map((letter) => {
            letterIndex += 1
            return (
              <span key={letterIndex} aria-hidden data-letter="" className="inline-block">
                {letter}
              </span>
            )
          })}
          {wordIndex < words.length - 1 && <span className="inline-block">&nbsp;</span>}
        </span>
      ))}
      <span className="sr-only">{label}</span>
    </span>
  )
}
