import {m} from 'motion/react'
import type {ReactNode} from 'react'
import {easeOut} from '@/lib/motion-tokens'
import {FRAMEWORK_SNIPPETS} from 'site-snippets'
import {FrameworkTabs} from './framework-tabs'
import {InitCommand} from './init-command'

export function InstallStep({
  number,
  title,
  body,
  children,
}: {
  number: string
  title: string
  body: string
  children?: ReactNode
}) {
  return (
    <m.div
      initial={{opacity: 0, y: 36}}
      whileInView={{opacity: 1, y: 0}}
      viewport={{once: true, amount: 0.2}}
      transition={{duration: 0.65, ease: easeOut}}
      className="not-prose grid grid-cols-1 gap-2 border-t text-base leading-normal py-[30px] last:border-b sm:grid-cols-[88px_1fr] sm:gap-6"
    >
      <div
        aria-hidden
        className="od-display text-[44px] font-extrabold leading-[0.9] tracking-[-0.04em] text-accent [-webkit-text-stroke:1.5px_var(--od-accent)] sm:text-[56px]"
      >
        {number}
      </div>
      <div className="min-w-0">
        <h3 className="mb-1.5 text-[17px] font-semibold tracking-[-0.01em]">{title}</h3>
        <p className="mb-3 max-w-[46ch] text-[13.5px] text-muted-foreground">{body}</p>
        {children}
      </div>
    </m.div>
  )
}

export function InstallSteps() {
  return (
    <>
      <InstallStep
        number="1"
        title="Install"
        body="Run init in your app folder. It adds one dev dependency and wires conciv into your build config. Nothing ships to production."
      >
        <InitCommand className="rounded-[10px] bg-card pl-4 text-[12.5px] leading-[1.7]" />
      </InstallStep>
      <InstallStep
        number="2"
        title="What init writes"
        body="Pick your build to see the config init writes, or add it by hand. Every entry is one import."
      >
        <FrameworkTabs.Root snippets={FRAMEWORK_SNIPPETS}>
          <FrameworkTabs.List />
          <FrameworkTabs.Panel>
            <FrameworkTabs.FileBar />
            <FrameworkTabs.Code />
            <FrameworkTabs.Note />
          </FrameworkTabs.Panel>
        </FrameworkTabs.Root>
      </InstallStep>
    </>
  )
}
