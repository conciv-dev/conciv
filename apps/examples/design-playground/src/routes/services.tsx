import type {LucideIcon} from 'lucide-react'
import {createFileRoute} from '@tanstack/react-router'
import {AppWindowMac, ArrowUpRight, ChartPie, Image as ImageIcon, SwatchBook, WandSparkles} from 'lucide-react'
import {Badge} from '@/components/ui/badge'

export const Route = createFileRoute('/services')({component: Services})

type Service = {icon: LucideIcon; tone: string; first: string; second: string}

const SERVICES: Service[] = [
  {icon: SwatchBook, tone: 'bg-blue-500/10 text-blue-500', first: 'Brand', second: 'Strategy'},
  {icon: WandSparkles, tone: 'bg-orange-400/10 text-orange-400', first: 'UI/UX', second: 'Design'},
  {icon: ChartPie, tone: 'bg-teal-400/10 text-teal-400', first: 'Analytics &', second: 'Reporting'},
  {icon: ImageIcon, tone: 'bg-sky-400/10 text-sky-400', first: 'Digital', second: 'Marketing'},
  {icon: AppWindowMac, tone: 'bg-red-500/10 text-red-500', first: 'Web', second: 'Development'},
]

const CARD = 'flex w-full flex-col items-start gap-12 overflow-clip rounded-[12px] p-8 xl:min-w-px xl:flex-1 xl:gap-16'
const HEADING = 'text-2xl font-medium tracking-[-1px]'

function Card({icon: Icon, tone, first, second}: Service) {
  return (
    <div className={`${CARD} ${tone}`}>
      <Icon className="size-8 shrink-0" aria-hidden="true" />
      <p className={`${HEADING} xl:w-full`}>
        {first}
        <br />
        {second}
      </p>
    </div>
  )
}

function RoundLink({href, label, onDark}: {href: string; label: string; onDark: boolean}) {
  const skin = onDark
    ? 'border border-background/50 bg-primary text-background'
    : 'bg-background text-primary shadow-xs'
  return (
    <a href={href} className={`flex items-center gap-4 rounded-full py-1 pr-1 pl-5 text-sm font-medium ${skin}`}>
      {label}
      <span className={`flex items-center justify-center rounded-full p-3 ${onDark ? 'bg-background' : 'bg-primary'}`}>
        <ArrowUpRight
          className={`size-4 shrink-0 ${onDark ? 'text-primary' : 'text-background'}`}
          strokeWidth={2.25}
          aria-hidden="true"
        />
      </span>
    </a>
  )
}

function Services() {
  return (
    <main className="flex w-full flex-col items-center overflow-clip bg-background">
      <section className="flex w-full flex-col items-center gap-8 overflow-clip px-4 py-8 xl:gap-16 xl:px-20 xl:py-24">
        <div className="flex w-full flex-col items-start gap-4 xl:px-16">
          <div className="flex w-full items-center justify-center">
            <Badge variant="outline" className="gap-1.5 bg-background px-3 py-1 text-sm font-normal">
              Services
            </Badge>
          </div>
          <div className="flex w-full flex-col items-center justify-center gap-1 xl:justify-start xl:gap-0">
            <h1 className="w-full text-center text-3xl font-medium tracking-[-1px] text-foreground xl:w-auto xl:text-5xl">
              Where innovation <br />
              meets aesthetics
            </h1>
          </div>
        </div>
        <div className="flex w-full items-start gap-6 xl:px-16">
          <div className="flex min-w-px flex-1 flex-col items-start gap-8 xl:gap-12">
            <div className="flex w-full flex-col items-start justify-center gap-6 xl:flex-row xl:items-center xl:justify-start">
              {SERVICES.map((service) => (
                <Card key={service.second} {...service} />
              ))}
            </div>
            <div className="flex w-full flex-col items-center gap-12 rounded-[12px] border border-border bg-primary p-8 xl:flex-row xl:justify-between xl:gap-0">
              <p className={`${HEADING} w-full text-center text-background xl:w-auto xl:text-left`}>
                See Our Work in Action. <br />
                Start Your Creative Journey with Us!
              </p>
              <div className="flex w-full flex-col items-center justify-center gap-3 xl:w-auto xl:shrink-0 xl:flex-row xl:justify-start">
                <RoundLink href="/contact" label="Let’s Collaborate" onDark={false} />
                <RoundLink href="/about-us" label="View Portfolio" onDark />
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
