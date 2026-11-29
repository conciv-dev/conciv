'use client'

import {useRef, useState} from 'react'
import {Check, TriangleAlert} from 'lucide-react'
import CopyIcon from '@/components/ui/copy-icon'
import {Button} from '@/components/ui/button'
import {SwapIndicator, SwapRoot} from '@/components/ui/swap'
import {Tooltip, TooltipContent, TooltipProvider, TooltipTrigger} from '@/components/ui/tooltip'
import {cn} from '@/lib/utils'

type Status = 'idle' | 'copied' | 'failed'

const RESET_MS = 2_000

const TOOLTIPS: Record<Status, string> = {idle: 'Copy', copied: 'Copied', failed: 'Copy failed'}

const ANNOUNCEMENTS: Record<Status, string> = {
  idle: '',
  copied: 'Copied to clipboard',
  failed: 'Could not copy to clipboard',
}

const ICON = 'block size-3.5'

export function ClipboardCopyButton({
  readText,
  className,
}: {
  readText: (button: HTMLButtonElement) => string
  className?: string
}) {
  const [status, setStatus] = useState<Status>('idle')
  const [engaged, setEngaged] = useState(false)
  const [open, setOpen] = useState(false)
  const reset = useRef<ReturnType<typeof setTimeout>>(undefined)
  const button = useRef<HTMLButtonElement>(null)
  const settle = (next: Status) => {
    setStatus(next)
    clearTimeout(reset.current)
    reset.current = setTimeout(() => setStatus('idle'), RESET_MS)
  }
  const copy = (button: HTMLButtonElement) => {
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(readText(button)))
      .then(
        () => settle('copied'),
        () => settle('failed'),
      )
  }
  const engage = () => setEngaged(true)
  return (
    <>
      <TooltipProvider delayDuration={300}>
        <Tooltip open={open} onOpenChange={setOpen}>
          <TooltipTrigger asChild>
            <Button
              ref={button}
              variant="ghost"
              size="icon-xs"
              aria-label={TOOLTIPS[status]}
              data-copied={status === 'copied' ? '' : undefined}
              data-copy-failed={status === 'failed' ? '' : undefined}
              className={cn('text-fd-muted-foreground hover:text-fd-accent-foreground', className)}
              onPointerEnter={engage}
              onFocus={engage}
              onPointerDown={(event) => {
                engage()
                event.preventDefault()
              }}
              onClick={(event) => {
                event.preventDefault()
                setOpen(true)
                copy(event.currentTarget)
              }}
            >
              {engaged || status !== 'idle' ? (
                <SwapRoot>
                  <SwapIndicator hidden={status === 'idle'}>
                    {status === 'failed' ? (
                      <TriangleAlert className={cn(ICON, 'text-destructive')} aria-hidden="true" />
                    ) : (
                      <Check className={cn(ICON, 'text-fd-primary')} aria-hidden="true" />
                    )}
                  </SwapIndicator>
                  <SwapIndicator hidden={status !== 'idle'}>
                    <CopyIcon className={ICON} />
                  </SwapIndicator>
                </SwapRoot>
              ) : (
                <SwapRoot>
                  <SwapIndicator>
                    <CopyIcon className={ICON} />
                  </SwapIndicator>
                </SwapRoot>
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent
            side="top"
            sideOffset={6}
            onPointerDownOutside={(event) => {
              if (event.target instanceof Node && button.current?.contains(event.target)) event.preventDefault()
            }}
          >
            {TOOLTIPS[status]}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <span role="status" aria-live="polite" className="sr-only">
        {ANNOUNCEMENTS[status]}
      </span>
    </>
  )
}
