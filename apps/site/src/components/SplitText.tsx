import {m} from 'motion/react'
import {easeOutCubic} from '@/lib/motion-tokens'

type SplitTextProps = {
  text: string
  tag: 'h2' | 'h3' | 'p'
  duration: number
  stagger: number
  distance: number
  className?: string
}

const TAGS = {h2: m.h2, h3: m.h3, p: m.p}

export default function SplitText({text, tag, duration, stagger, distance, className}: SplitTextProps) {
  const Tag = TAGS[tag]
  return (
    <Tag
      aria-label={text}
      className={`inline-block overflow-hidden whitespace-normal wrap-break-word ${className ?? ''}`}
      initial="hidden"
      whileInView="shown"
      viewport={{once: true, amount: 0, margin: '0px 0px -20% 0px'}}
      transition={{staggerChildren: stagger}}
    >
      {text.split(' ').map((word, index) => (
        <span key={index}>
          {index > 0 && ' '}
          <m.span
            aria-hidden
            className="relative inline-block will-change-[transform,opacity]"
            variants={{hidden: {opacity: 0, y: distance}, shown: {opacity: 1, y: 0}}}
            transition={{duration, ease: easeOutCubic}}
          >
            {word}
          </m.span>
        </span>
      ))}
    </Tag>
  )
}
