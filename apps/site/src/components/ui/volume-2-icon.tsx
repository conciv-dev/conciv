import {m} from 'motion/react'
import {AnimatedSvg, type IconProps, type IconVariants} from './animated-svg'

const INNER_WAVE: IconVariants = {
  rest: {scale: 1, opacity: 1, transition: {duration: 0.2, ease: 'easeInOut'}},
  active: {scale: [1, 1.2, 1], opacity: [1, 0.6, 1], transition: {duration: 0.6, ease: 'easeInOut'}},
}

const OUTER_WAVE: IconVariants = {
  rest: {scale: 1, opacity: 1, transition: {duration: 0.2, ease: 'easeInOut'}},
  active: {scale: [1, 1.3, 1], opacity: [1, 0.4, 1], transition: {duration: 0.7, ease: 'easeInOut', delay: 0.1}},
}

export default function Volume2Icon(props: IconProps) {
  return (
    <AnimatedSvg {...props}>
      <path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
      <m.path variants={INNER_WAVE} d="M16 9a5 5 0 0 1 0 6" style={{transformOrigin: '16px 12px'}} />
      <m.path variants={OUTER_WAVE} d="M19.364 18.364a9 9 0 0 0 0-12.728" style={{transformOrigin: '19.364px 12px'}} />
    </AnimatedSvg>
  )
}
