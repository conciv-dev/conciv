import {RotateCcw} from 'lucide-react'
import {Button} from '@/components/ui/button'

export function PlaygroundFailure({failure, className}: {failure: string; className: string}) {
  return (
    <div className={className}>
      <div role="alert" className="flex max-w-md flex-col items-start gap-3 rounded-xl border bg-fd-card p-4 text-sm">
        <p className="font-medium text-fd-foreground">The playground did not start.</p>
        <p className="text-fd-muted-foreground">{failure}</p>
        <Button type="button" variant="outline" onClick={() => location.reload()}>
          <RotateCcw aria-hidden="true" />
          Try again
        </Button>
      </div>
    </div>
  )
}
