import {m} from 'motion/react'
import {useTheme} from 'next-themes'
import {Button} from '@/components/ui/button'
import SunIcon from '@/components/ui/sun-icon'
import MoonIcon from '@/components/ui/moon-icon'
import {iconTrigger} from '@/components/ui/animated-svg'
import {cn} from 'cn'
import {useSound} from '@/lib/sounds'

export function ThemeToggle({className}: {className?: string}) {
  const {resolvedTheme, setTheme} = useTheme()
  const toLight = useSound('guitar-toggle-on')
  const toDark = useSound('guitar-toggle-off')
  return (
    <Button asChild variant="ghost" className={cn('h-auto p-2 text-muted-foreground hover:text-foreground', className)}>
      <m.button
        {...iconTrigger}
        type="button"
        aria-label="Toggle theme"
        onPointerDown={resolvedTheme === 'dark' ? toLight : toDark}
        onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
      >
        <SunIcon className="size-4 dark:hidden" />
        <MoonIcon className="hidden size-4 dark:block" />
      </m.button>
    </Button>
  )
}
