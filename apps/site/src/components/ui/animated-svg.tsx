import {useId, useImperativeHandle, type ComponentProps, type ReactNode, type Ref} from 'react'
import {m, useAnimate} from 'motion/react'
import {useReducedMotion} from '@/lib/use-reduced-motion'
import type {AnimatedIconHandle} from './types'

type Animate = ReturnType<typeof useAnimate>[1]

export type IconProps = {ref?: Ref<AnimatedIconHandle>; className?: string}

type AnimatedSvgProps = IconProps &
  Omit<ComponentProps<typeof m.svg>, 'ref' | 'children'> & {
    start: (animate: Animate) => void
    stop: (animate: Animate) => void
    children: ReactNode
  }

export function AnimatedSvg({ref, start, stop, children, ...svgProps}: AnimatedSvgProps) {
  const [scope, animate] = useAnimate()
  useImperativeHandle(ref, () => ({startAnimation: () => start(animate), stopAnimation: () => stop(animate)}))
  return (
    <m.svg
      ref={scope}
      xmlns="http://www.w3.org/2000/svg"
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{overflow: 'visible'}}
      {...svgProps}
    >
      {children}
    </m.svg>
  )
}

export type FillDelay = {readonly fill: number; readonly drain: number}

export type FillIconProps = IconProps & {delay?: FillDelay}

type FillPathProps = FillIconProps & {d: string; fillClassName: string; strokeWidth?: number; wiggle?: boolean}

export function FillIcon({
  d,
  fillClassName,
  strokeWidth = 2,
  delay = {fill: 0, drain: 0},
  wiggle = false,
  ...props
}: FillPathProps) {
  const clipId = useId()
  const reduced = useReducedMotion()
  return (
    <AnimatedSvg
      {...props}
      strokeWidth={strokeWidth}
      start={(animate) => {
        if (wiggle && !reduced) {
          animate('.icon-wiggle', {scale: [1, 1.1, 1], rotate: [0, -5, 5, 0]}, {duration: 0.5, ease: 'easeInOut'})
        }
        animate(
          '.icon-fill-clip',
          {attrY: 0},
          reduced ? {duration: 0} : {duration: 0.45, ease: 'easeOut', delay: delay.fill},
        )
      }}
      stop={(animate) => {
        if (wiggle && !reduced) {
          animate('.icon-wiggle', {scale: 1, rotate: 0}, {duration: 0.2, ease: 'easeOut'})
        }
        animate(
          '.icon-fill-clip',
          {attrY: 24},
          reduced ? {duration: 0} : {duration: 0.3, ease: 'easeIn', delay: delay.drain},
        )
      }}
    >
      <defs>
        <clipPath id={clipId}>
          <rect className="icon-fill-clip" x={-2} y={24} width={28} height={28} />
        </clipPath>
      </defs>
      <m.g className="icon-wiggle" style={{transformOrigin: 'center'}}>
        <path d={d} className={fillClassName} stroke="none" clipPath={`url(#${clipId})`} />
        <path d={d} />
      </m.g>
    </AnimatedSvg>
  )
}
