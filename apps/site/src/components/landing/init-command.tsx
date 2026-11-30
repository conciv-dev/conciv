import {cn} from 'cn'
import {CopyButton} from '@/components/copy-button'

const INIT_COMMAND = 'npx @conciv/cli@latest init'

export function InitCommand({className}: {className?: string}) {
  return (
    <div className={cn('flex items-center gap-2.5 rounded-lg border py-2 pr-2 font-mono', className)}>
      <span className="text-primary">$</span>
      <span className="min-w-0 flex-1 wrap-anywhere">{INIT_COMMAND}</span>
      <CopyButton
        readText={() => INIT_COMMAND}
        label="Copy install command"
        className="size-7 rounded-md border bg-background"
      />
    </div>
  )
}
