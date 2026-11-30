import {useId, type ComponentProps, type ReactNode} from 'react'
import {m, type MotionProps, type TargetAndTransition} from 'motion/react'

export const iconTrigger: Pick<MotionProps, 'initial' | 'whileHover' | 'whileFocus'> = {
  initial: 'rest',
  whileHover: 'active',
  whileFocus: 'active',
}

export type IconVariants = {rest: TargetAndTransition; active: TargetAndTransition}

export type IconProps = {className?: string}

export function AnimatedSvg({
  children,
  ...svgProps
}: Omit<ComponentProps<typeof m.svg>, 'children'> & {children: ReactNode}) {
  return (
    <m.svg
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

type FillPathProps = FillIconProps & {d: string; fillClassName: string; strokeWidth: number}

const WIGGLE: IconVariants = {
  rest: {scale: 1, rotate: 0, transition: {duration: 0.2, ease: 'easeOut'}},
  active: {scale: [1, 1.1, 1], rotate: [0, -5, 5, 0], transition: {duration: 0.5, ease: 'easeInOut'}},
}

export function FillIcon({d, fillClassName, strokeWidth, delay = {fill: 0, drain: 0}, ...props}: FillPathProps) {
  const clipId = useId()
  const fill: IconVariants = {
    rest: {attrY: 24, transition: {duration: 0.3, ease: 'easeIn', delay: delay.drain}},
    active: {attrY: 0, transition: {duration: 0.45, ease: 'easeOut', delay: delay.fill}},
  }
  return (
    <AnimatedSvg {...props} strokeWidth={strokeWidth}>
      <defs>
        <clipPath id={clipId}>
          <m.rect variants={fill} x={-2} width={28} height={28} />
        </clipPath>
      </defs>
      <m.g variants={WIGGLE} style={{transformOrigin: 'center'}}>
        <path d={d} className={fillClassName} stroke="none" clipPath={`url(#${clipId})`} />
        <path d={d} />
      </m.g>
    </AnimatedSvg>
  )
}
