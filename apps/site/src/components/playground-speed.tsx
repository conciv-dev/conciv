import {PLAYGROUND_SPEEDS, type PlaygroundSpeed} from '@/playground/shell-api'
import {Button} from './ui/button'
import {FRAME_BUTTON} from './demo-frame'
import {cn} from 'cn'

function nextSpeed(speeds: readonly PlaygroundSpeed[], speed: PlaygroundSpeed): PlaygroundSpeed {
  return speeds[(speeds.indexOf(speed) + 1) % speeds.length] ?? speed
}

export function PlaygroundSpeedButton({
  speed,
  speeds = PLAYGROUND_SPEEDS,
  onSpeed,
}: {
  speed: PlaygroundSpeed
  speeds?: readonly PlaygroundSpeed[]
  onSpeed: (speed: PlaygroundSpeed) => void
}) {
  return (
    <Button
      variant="outline"
      size="xs"
      aria-label={`Playback speed, ${speed}x`}
      className={cn(FRAME_BUTTON, 'font-mono text-[11px] tabular-nums')}
      onClick={() => onSpeed(nextSpeed(speeds, speed))}
    >
      {speed}x
    </Button>
  )
}
