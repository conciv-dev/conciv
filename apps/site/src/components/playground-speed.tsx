import {PLAYGROUND_SPEEDS, type PlaygroundSpeed} from '@/playground/shell-api'
import {Slider} from './ui/slider'

export function PlaygroundSpeedSlider({
  speed,
  onSpeed,
}: {
  speed: PlaygroundSpeed
  onSpeed: (speed: PlaygroundSpeed) => void
}) {
  const label = `${speed}x`
  return (
    <div className="flex items-center gap-2 pe-1">
      <Slider
        className="w-16 [&_[data-slot=slider-range]]:bg-muted-foreground/60 [&_[data-slot=slider-thumb]]:size-2.5 [&_[data-slot=slider-thumb]]:border-muted-foreground"
        thumb={{'aria-label': 'Playback speed', 'aria-valuetext': label}}
        min={0}
        max={PLAYGROUND_SPEEDS.length - 1}
        step={1}
        value={[PLAYGROUND_SPEEDS.indexOf(speed)]}
        onValueChange={([index]) => {
          const next = PLAYGROUND_SPEEDS[index ?? -1]
          if (next !== undefined) onSpeed(next)
        }}
      />
      <span className="w-8 font-mono text-[11px] text-muted-foreground tabular-nums" aria-hidden="true">
        {label}
      </span>
    </div>
  )
}
