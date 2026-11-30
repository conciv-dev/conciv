import {m} from 'motion/react'
import {MessageRow} from './message-row'
import type {Message} from './demo-data'

export function Transcript({messages, hint}: {messages: Message[]; hint: boolean}) {
  return (
    <div data-lenis-prevent className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto [scrollbar-width:thin]">
      <div className="mb-auto flex flex-col gap-2.5 p-4">
        {messages.map((message, index) => (
          <m.div
            key={index}
            initial={{opacity: 0, y: 8}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.35, ease: 'easeOut'}}
          >
            <MessageRow message={message} />
          </m.div>
        ))}
        {hint && (
          <div className="font-mono text-[12px] text-muted-foreground/60">
            try: grab the <span className="text-primary/70">Get started</span> button →
          </div>
        )}
      </div>
    </div>
  )
}
