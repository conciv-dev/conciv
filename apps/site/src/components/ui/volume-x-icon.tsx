import {m} from 'motion/react'
import {AnimatedSvg, type IconProps, type IconVariants} from './animated-svg'

const SPEAKER: IconVariants = {
  rest: {x: 0, transition: {duration: 0.2, ease: 'easeOut'}},
  active: {x: [-1, 1, -1, 0], transition: {duration: 0.3, ease: 'easeInOut'}},
}

const CROSS: IconVariants = {
  rest: {scale: 1, transition: {duration: 0.2, ease: 'easeOut'}},
  active: {scale: [1, 1.15, 1], transition: {duration: 0.4, ease: 'easeOut', delay: 0.3}},
}

export default function VolumeXIcon(props: IconProps) {
  return (
    <AnimatedSvg {...props}>
      <m.path
        variants={SPEAKER}
        d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"
      />
      <m.g variants={CROSS} style={{transformOrigin: '19px 12px'}}>
        <line x1="22" x2="16" y1="9" y2="15" />
        <line x1="16" x2="22" y1="9" y2="15" />
      </m.g>
    </AnimatedSvg>
  )
}
