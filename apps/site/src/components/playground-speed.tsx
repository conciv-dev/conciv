import {PLAYGROUND_SPEEDS, type PlaygroundSpeed} from '@/playground/shell-api'
import {Button} from './ui/button'
import {FRAME_BUTTON} from './demo-frame'
import {cn} from '@/lib/utils'

function nextSpeed(speed: PlaygroundSpeed): PlaygroundSpeed {
  return PLAYGROUND_SPEEDS[(PLAYGROUND_SPEEDS.indexOf(speed) + 1) % PLAYGROUND_SPEEDS.length] ?? speed
}

export function PlaygroundSpeedButton({
  speed,
  onSpeed,
}: {
  speed: PlaygroundSpeed
  onSpeed: (speed: PlaygroundSpeed) => void
}) {
  return (
    <Button
      variant="outline"
      size="xs"
      aria-label={`Playback speed, ${speed}x`}
      className={cn(FRAME_BUTTON, 'font-mono text-[11px] tabular-nums')}
      onClick={() => onSpeed(nextSpeed(speed))}
    >
      {speed}x
    </Button>
  )
}
