import {m} from 'motion/react'
import {Button} from '@/components/ui/button'
import Volume2Icon from '@/components/ui/volume-2-icon'
import VolumeXIcon from '@/components/ui/volume-x-icon'
import {SwapIndicator, SwapRoot} from '@/components/ui/swap'
import {iconTrigger} from '@/components/ui/animated-svg'
import {setSoundsMuted, useSoundsMuted, useUnmuteSound} from '@/lib/sounds'
import {cn} from 'cn'

export function SoundToggle({className}: {className?: string}) {
  const muted = useSoundsMuted()
  const unmuteSound = useUnmuteSound()
  return (
    <Button asChild variant="ghost" className={cn('h-auto p-2 text-muted-foreground hover:text-foreground', className)}>
      <m.button
        {...iconTrigger}
        type="button"
        aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
        aria-pressed={muted}
        onPointerDown={muted ? unmuteSound : undefined}
        onClick={() => setSoundsMuted(!muted)}
      >
        <SwapRoot>
          <SwapIndicator hidden={!muted}>
            <VolumeXIcon className="size-4" />
          </SwapIndicator>
          <SwapIndicator hidden={muted}>
            <Volume2Icon className="size-4" />
          </SwapIndicator>
        </SwapRoot>
      </m.button>
    </Button>
  )
}
