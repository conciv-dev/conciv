import {Link, useSearch} from '@tanstack/react-router'
import {Button} from '@/components/ui/button'
import {useLiveWidget} from '@/lib/live-widget-context'
import {tryButtonLabel} from '@/lib/try-state'

export function TryLiveButton() {
  const {starting, panel, connected} = useLiveWidget()
  const tryRequested = useSearch({strict: false, select: (search) => search.try === 1})
  const pending = tryRequested && starting
  return (
    <div className="mt-6">
      <Button variant="default" asChild aria-busy={pending}>
        <Link
          to="/"
          search={(previous) => ({...previous, try: 1})}
          resetScroll={false}
          onClick={() => {
            if (!tryRequested) return
            panel?.open().catch((error: unknown) => console.error('conciv panel did not open', error))
          }}
        >
          <span className="size-1.5 rounded-full bg-primary-foreground" aria-hidden />
          {tryButtonLabel({connected, pending})}
        </Link>
      </Button>
    </div>
  )
}
