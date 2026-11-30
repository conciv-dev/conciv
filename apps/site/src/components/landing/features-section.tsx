import {m, stagger, useMotionValue, useReducedMotion, useSpring, useTransform} from 'motion/react'
import {Fragment, useRef, type ForwardRefExoticComponent, type RefAttributes} from 'react'
import {easeOut} from '@/lib/motion-tokens'
import type {AnimatedIconHandle, AnimatedIconProps} from '@/components/ui/types'
import MessageCircleIcon from '@/components/ui/message-circle-icon'
import MousePointer2Icon from '@/components/ui/mouse-pointer-2-icon'
import TerminalIcon from '@/components/ui/terminal-icon'
import PlugConnectedIcon from '@/components/ui/plug-connected-icon'
import PenIcon from '@/components/ui/pen-icon'
import ShieldCheck from '@/components/ui/shield-check'

type AnimatedIcon = ForwardRefExoticComponent<AnimatedIconProps & RefAttributes<AnimatedIconHandle>>

type Capability = {icon: AnimatedIcon; title: string; body: string}

const CAPABILITIES: Capability[] = [
  {
    icon: MessageCircleIcon,
    title: 'Chat in-app',
    body: 'Talk to an agent that sees your running page and streams its reasoning live.',
  },
  {
    icon: MousePointer2Icon,
    title: 'Page control',
    body: 'It grabs elements, clicks, fills, and live-edits the DOM of the page you are on.',
  },
  {
    icon: TerminalIcon,
    title: 'Live tests',
    body: 'Run Vitest and watch pass/fail cards render inside the app.',
  },
  {
    icon: PlugConnectedIcon,
    title: 'Plugins',
    body: 'Add a plugin to your conciv config and the agent gets new tools, with their own cards in the chat.',
  },
  {
    icon: PenIcon,
    title: 'Shared whiteboard',
    body: 'An Excalidraw canvas you and the agent draw on together, with source-anchored comments.',
  },
  {
    icon: ShieldCheck,
    title: 'Approvals',
    body: 'When the agent asks for permission, a card in the thread lets you approve or deny it.',
  },
]

const TILT_MAX = 7
const TILT_SPRING = {stiffness: 300, damping: 28}

function CapabilityCard({capability}: {capability: Capability}) {
  const Icon = capability.icon
  const cardRef = useRef<HTMLDivElement>(null)
  const iconRef = useRef<AnimatedIconHandle>(null)
  const reduced = useReducedMotion()

  const normX = useMotionValue(0.5)
  const normY = useMotionValue(0.5)
  const rotateX = useSpring(useTransform(normY, [0, 1], [TILT_MAX, -TILT_MAX]), TILT_SPRING)
  const rotateY = useSpring(useTransform(normX, [0, 1], [-TILT_MAX, TILT_MAX]), TILT_SPRING)

  const track = (event: React.MouseEvent<HTMLDivElement>) => {
    if (reduced) return
    const rect = cardRef.current?.getBoundingClientRect()
    if (!rect) return
    normX.set((event.clientX - rect.left) / rect.width)
    normY.set((event.clientY - rect.top) / rect.height)
  }

  const enter = () => {
    iconRef.current?.startAnimation()
  }

  const leave = () => {
    normX.set(0.5)
    normY.set(0.5)
    iconRef.current?.stopAnimation()
  }

  return (
    <m.div
      ref={cardRef}
      onMouseMove={track}
      onMouseEnter={enter}
      onMouseLeave={leave}
      style={{rotateX: reduced ? 0 : rotateX, rotateY: reduced ? 0 : rotateY, transformPerspective: 900}}
      className="group relative flex h-full flex-col gap-4 overflow-hidden rounded-[14px] border bg-card p-6 transition-[border-color,opacity] duration-200 ease-out group-has-[:hover]/capabilities:not-hover:opacity-55 hover:border-primary/35"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 [background:radial-gradient(ellipse_at_18%_12%,var(--od-accent-soft),transparent_60%)] [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100"
      />
      <div className="relative z-10 grid size-10 place-items-center rounded-[10px] bg-accent text-accent-foreground">
        <Icon size={19} />
      </div>
      <div className="relative z-10">
        <h3 className="text-[15px] font-semibold tracking-[-0.01em]">{capability.title}</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{capability.body}</p>
      </div>
      <div
        aria-hidden
        className="absolute bottom-0 left-0 h-[2px] w-0 transition-[width] duration-500 ease-out [background:linear-gradient(90deg,var(--od-accent),transparent)] group-hover:w-full"
      />
    </m.div>
  )
}

const HEADING = 'The whole dev loop, in the page'.split(' ')

const HEADING_WORD = {hidden: {opacity: 0, y: 22}, shown: {opacity: 1, y: 0}}

export function FeaturesSection() {
  return (
    <section className="od-dots relative">
      <div className="mx-auto max-w-[1180px] px-8 pb-[72px] pt-[52px]">
        <p className="mb-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-primary">
          Capabilities
        </p>
        <m.h2
          initial="hidden"
          whileInView="shown"
          viewport={{once: true, margin: '-100px'}}
          transition={{delayChildren: stagger(0.04)}}
          className="od-display mb-2 text-[clamp(28px,3.4vw,40px)] font-bold tracking-[-0.025em]"
        >
          {HEADING.map((word, index) => (
            <Fragment key={index}>
              {index > 0 && ' '}
              <m.span variants={HEADING_WORD} transition={{duration: 0.7, ease: easeOut}} className="inline-block">
                {word}
              </m.span>
            </Fragment>
          ))}
        </m.h2>
        <p className="mb-10 max-w-[52ch] text-muted-foreground">
          Everything the agent does happens on the page you are looking at. It reads the page's DOM, and its work
          streams into the thread.
        </p>
        <ul className="group/capabilities grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((capability, index) => (
            <m.li
              key={capability.title}
              initial={{opacity: 0, y: 44}}
              whileInView={{opacity: 1, y: 0}}
              viewport={{once: true, amount: 0.15}}
              transition={{duration: 0.7, ease: easeOut, delay: index * 0.06}}
            >
              <CapabilityCard capability={capability} />
            </m.li>
          ))}
        </ul>
      </div>
    </section>
  )
}
