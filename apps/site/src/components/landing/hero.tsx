import {Link} from '@tanstack/react-router'
import {Badge} from '@/components/ui/badge'
import {useIsMobile} from '@/lib/use-is-mobile'
import {TryLiveButton} from './try-live-button'
import {InstallChip} from './install-chip'
import {Playground} from '../playground'
import changeHeading from '@/demos/scripts/change-heading'

export function Hero() {
  const isMobile = useIsMobile()
  return (
    <header className="mx-auto grid max-w-[1180px] gap-14 px-8 pb-12 pt-3 md:pt-10">
      <div>
        <Badge
          variant="outline"
          className="mb-4 max-w-full gap-2 border-primary/30 font-mono text-[11.5px] uppercase tracking-[0.06em] text-primary sm:tracking-[0.12em]"
        >
          <span className="size-1.5 rounded-full bg-primary" /> Beta · Dev-only · Open source
        </Badge>
        <p className="mb-3 font-mono text-[13px] font-semibold uppercase tracking-[0.3em] text-primary">Conceive it.</p>
        <h1 className="od-display mb-5 text-[clamp(40px,5.2vw,62px)] font-bold leading-[1.02] tracking-[-0.03em]">
          Your coding agent, living inside your <span className="od-underline">running app</span>.
        </h1>
        <p className="mb-8 max-w-[30ch] text-[18px] text-muted-foreground">
          Add conciv to your build. Then <b className="font-semibold text-foreground">chat</b>, let it{' '}
          <b className="font-semibold text-foreground">drive the page</b>, and{' '}
          <b className="font-semibold text-foreground">run your tests</b>, without ever leaving the thing you're
          building.
        </p>
        {isMobile ? (
          <p className="text-[13.5px] text-muted-foreground">
            The live try-it flow needs a terminal, so it's desktop-only.{' '}
            <Link
              to="/docs/$"
              params={{_splat: 'getting-started'}}
              className="font-semibold text-primary hover:underline"
            >
              Read Getting started →
            </Link>
          </p>
        ) : (
          <>
            <InstallChip />
            <TryLiveButton />
          </>
        )}
      </div>
      <Playground page="vite-react" script={changeHeading} className="my-0 min-w-0" />
    </header>
  )
}
