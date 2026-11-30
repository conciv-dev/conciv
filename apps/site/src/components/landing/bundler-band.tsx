import {Link} from '@tanstack/react-router'
import {cn} from 'cn'

const BUNDLERS = [
  {icon: '/icons/vite.svg', name: 'Vite', splat: 'bundlers/vite'},
  {icon: '/icons/nextjs.svg', name: 'Next.js', splat: 'bundlers/nextjs'},
  {icon: '/icons/webpack.svg', name: 'webpack', splat: 'bundlers/webpack'},
  {icon: '/icons/rspack.svg', name: 'Rspack', splat: 'bundlers/rspack'},
  {icon: '/icons/apple.svg', name: 'iOS', splat: 'bundlers/ios', iconClassName: 'size-4 -translate-y-px'},
]

function BundlerList({copy}: {copy: boolean}) {
  return (
    <ul aria-hidden={copy || undefined} className="flex shrink-0 items-center gap-12 pr-12">
      {BUNDLERS.map((bundler) => (
        <li key={bundler.name}>
          <Link
            to="/docs/$"
            params={{_splat: bundler.splat}}
            tabIndex={copy ? -1 : undefined}
            className="inline-flex items-center gap-2.5 font-mono text-sm font-semibold text-muted-foreground opacity-70 grayscale transition-[opacity,filter,color] duration-200 hover:text-foreground hover:opacity-100 hover:grayscale-0"
          >
            <img src={bundler.icon} alt="" className={cn('size-4.5', bundler.iconClassName)} loading="lazy" />
            {bundler.name}
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function BundlerBand() {
  return (
    <section aria-label="Supported bundlers" className="border-y bg-background/50 py-4">
      <p className="mb-2.5 text-center font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        Add it to your build
      </p>
      <div className="mx-auto flex max-w-[1180px] overflow-hidden mask-x-from-90%">
        <div className="flex w-max animate-marquee hover:paused focus-within:paused motion-reduce:animate-none">
          <BundlerList copy={false} />
          <BundlerList copy />
        </div>
      </div>
    </section>
  )
}
