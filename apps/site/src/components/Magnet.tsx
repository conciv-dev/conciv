import {animate, m, useMotionValue} from 'motion/react'
import {useRef, type ReactNode} from 'react'

type MagnetProps = {
  children: ReactNode
  padding: number
  magnetStrength: number
}

export default function Magnet({children, padding, magnetStrength}: MagnetProps) {
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const active = useRef(false)

  const followPointer = (wrapper: HTMLDivElement) => {
    const onMouseMove = (event: MouseEvent) => {
      const {left, top, width, height} = wrapper.getBoundingClientRect()
      const centerX = left + width / 2
      const centerY = top + height / 2
      const near =
        Math.abs(centerX - event.clientX) < width / 2 + padding &&
        Math.abs(centerY - event.clientY) < height / 2 + padding
      if (near) {
        active.current = true
        animate(x, (event.clientX - centerX) / magnetStrength, {duration: 0.3, ease: 'easeOut'})
        animate(y, (event.clientY - centerY) / magnetStrength, {duration: 0.3, ease: 'easeOut'})
      } else if (active.current) {
        active.current = false
        animate(x, 0, {duration: 0.5, ease: 'easeInOut'})
        animate(y, 0, {duration: 0.5, ease: 'easeInOut'})
      }
    }
    window.addEventListener('mousemove', onMouseMove)
    return () => window.removeEventListener('mousemove', onMouseMove)
  }

  return (
    <div ref={followPointer} className="relative inline-block">
      <m.div style={{x, y}} className="will-change-transform">
        {children}
      </m.div>
    </div>
  )
}
