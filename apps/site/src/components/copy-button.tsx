import {m} from 'motion/react'
import {useRef, useState} from 'react'
import type {MutationStatus} from '@tanstack/react-query'
import {Check, TriangleAlert} from 'lucide-react'
import {iconTrigger} from '@/components/ui/animated-svg'
import CopyIcon from '@/components/ui/copy-icon'
import {Button} from '@/components/ui/button'
import {SwapIndicator, SwapRoot} from '@/components/ui/swap'
import {Tooltip, TooltipContent, TooltipProvider, TooltipTrigger} from '@/components/ui/tooltip'
import {cn} from 'cn'
import {useCopy} from '@/lib/use-copy'
import {useSound} from '@/lib/sounds'

const TOOLTIPS: Record<MutationStatus, string> = {
  idle: 'Copy',
  pending: 'Copy',
  success: 'Copied',
  error: 'Copy failed',
}

const ANNOUNCEMENTS: Record<MutationStatus, string> = {
  idle: '',
  pending: '',
  success: 'Copied to clipboard',
  error: 'Could not copy to clipboard',
}

const ICON = 'block size-3.5'

export function CopyButton({
  readText,
  label = 'Copy',
  className,
}: {
  readText: (button: HTMLButtonElement) => string
  label?: string
  className?: string
}) {
  const {copy, status} = useCopy()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const sound = useSound('hi75-soft')
  const settled = status === 'success' || status === 'error'
  return (
    <>
      <TooltipProvider delayDuration={300}>
        <Tooltip open={open} onOpenChange={setOpen}>
          <TooltipTrigger asChild>
            <Button
              asChild
              variant="ghost"
              size="icon-xs"
              className={cn('text-fd-muted-foreground hover:text-fd-accent-foreground', className)}
            >
              <m.button
                {...iconTrigger}
                ref={button}
                type="button"
                aria-label={settled ? TOOLTIPS[status] : label}
                onPointerDown={(event) => {
                  sound()
                  event.preventDefault()
                }}
                onClick={(event) => {
                  event.preventDefault()
                  setOpen(true)
                  copy(readText(event.currentTarget))
                }}
              >
                <SwapRoot>
                  <SwapIndicator hidden={!settled}>
                    {status === 'error' ? (
                      <TriangleAlert className={cn(ICON, 'text-destructive')} aria-hidden="true" />
                    ) : (
                      <Check className={cn(ICON, 'text-fd-primary')} aria-hidden="true" />
                    )}
                  </SwapIndicator>
                  <SwapIndicator hidden={settled}>
                    <CopyIcon className={ICON} />
                  </SwapIndicator>
                </SwapRoot>
              </m.button>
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
