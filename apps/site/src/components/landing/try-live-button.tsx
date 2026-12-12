import {skipToken, useQuery} from '@tanstack/react-query'
import {Link} from '@tanstack/react-router'
import {Button} from '@/components/ui/button'
import {CONNECTED_KEY, tryButtonLabel} from '@/lib/try-state'

function useConcivConnected(): boolean {
  const connected = useQuery<boolean>({queryKey: CONNECTED_KEY, queryFn: skipToken, gcTime: Infinity})
  return connected.data ?? false
}

export function TryLiveButton() {
  const isConnected = useConcivConnected()
  return (
    <div className="mt-6">
      <Button variant="default" asChild>
        <Link to="/" search={(previous) => ({...previous, try: 1})} resetScroll={false}>
          <span className="size-1.5 rounded-full bg-primary-foreground" aria-hidden />
          {tryButtonLabel({connected: isConnected})}
        </Link>
      </Button>
    </div>
  )
}
