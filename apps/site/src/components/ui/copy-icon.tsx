import {m} from 'motion/react'
import {AnimatedSvg, type IconProps} from './animated-svg'

export default function CopyIcon(props: IconProps) {
  return (
    <AnimatedSvg
      {...props}
      start={(animate) => {
        animate('.copy-front', {x: [0, -2, 0], y: [0, -2, 0]}, {duration: 0.5, ease: 'easeInOut'})
        animate('.copy-back', {x: [0, 1, 0], y: [0, 1, 0]}, {duration: 0.5, ease: 'easeInOut'})
      }}
      stop={(animate) => {
        animate('.copy-front', {x: 0, y: 0}, {duration: 0.2, ease: 'easeOut'})
        animate('.copy-back', {x: 0, y: 0}, {duration: 0.2, ease: 'easeOut'})
      }}
    >
      <m.g className="copy-back">
        <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
      </m.g>
      <m.g className="copy-front">
        <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      </m.g>
    </AnimatedSvg>
  )
}
