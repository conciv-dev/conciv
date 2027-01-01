import type {ComponentProps} from 'react'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {ArrowUpRight, Check} from 'lucide-react'
import {Separator} from '@/components/ui/separator'
import {createFileRoute} from '@tanstack/react-router'

export const Route = createFileRoute('/pricing')({component: Pricing})

const PLANS = [
  {
    tint: 'bg-blue-500/10',
    plan: 'Starter',
    blurb: 'For companies who need design\nsupport. One request at a time',
    price: '$2500',
    features: [
      'Design Updates',
      'Mid-level Designer',
      'SEO Optimization',
      'Monthly Analytics',
      '2x Calls per Month',
      'License free Assets',
    ],
  },
  {
    tint: 'bg-teal-400/20',
    plan: 'Pro',
    blurb: 'For companies who need design\nsupport. One request at a time',
    price: '$3800',
    features: [
      'Everything on Starter',
      'Developer updates',
      'Digital Marketing',
      'Weekly Analytics',
      '8x Calls per Month',
      'Premium Assets',
    ],
  },
]

function Plan({tint, plan, blurb, price, features, ...rest}: (typeof PLANS)[number] & ComponentProps<'div'>) {
  return (
    <div
      {...rest}
      className={`flex w-full flex-col items-start gap-8 rounded-[12px] p-8 xl:flex-1 xl:gap-0 xl:p-10 ${tint}`}
    >
      <div className="flex w-full flex-col items-start gap-6 xl:flex-row xl:gap-10">
        <div className="flex w-full flex-col items-start gap-6 xl:flex-1 xl:justify-between xl:gap-12 xl:self-stretch">
          <div className="flex w-full flex-col items-start gap-3">
            <Badge className="rounded-xl border-0 px-3 py-1 text-sm font-normal">{plan}</Badge>
            <p className="w-full text-sm whitespace-pre-line text-muted-foreground">{blurb}</p>
          </div>
          <div className="flex w-full flex-col items-start gap-4">
            <div className="flex w-full items-end gap-1">
              <p className="text-4xl font-semibold tracking-[-1px] text-card-foreground xl:text-5xl">{price}</p>
              <div className="flex items-center justify-center pb-1">
                <p className="text-base text-muted-foreground">/month</p>
              </div>
            </div>
            <Button className="h-auto justify-start gap-4 rounded-full bg-background py-1 pr-1 pl-5 text-foreground shadow-xs hover:bg-background">
              Let’s Collaborate
              <span className="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <ArrowUpRight className="size-4" />
              </span>
            </Button>
          </div>
        </div>
        <Separator className="xl:hidden" />
        <Separator orientation="vertical" className="hidden self-stretch data-[orientation=vertical]:h-auto xl:block" />
        <div className="flex w-full flex-col items-start gap-3 xl:flex-1">
          <p className="w-full text-xl leading-[30px] font-medium text-card-foreground">Features</p>
          <div className="flex w-full flex-col items-start gap-3">
            {features.map((feature) => (
              <div key={feature} className="flex w-full items-center gap-2">
                <Check className="size-4 shrink-0 text-card-foreground" />
                <p className="flex-1 text-base text-card-foreground">{feature}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function Pricing() {
  return (
    <main className="flex w-full flex-col items-center bg-background">
      <section className="flex w-full flex-col items-center gap-8 overflow-clip px-4 py-8 xl:gap-12 xl:p-20">
        <div className="flex w-full flex-col items-start gap-4 xl:items-center xl:px-16">
          <div className="flex w-full items-center justify-center">
            <Badge variant="outline" className="bg-background px-3 py-1 text-sm font-normal">
              Pricing
            </Badge>
          </div>
          <div className="flex w-full flex-col items-center">
            <p className="text-center text-3xl font-medium tracking-[-1px] text-foreground xl:text-5xl">
              Pick the plan that <br />
              fits your start-up
            </p>
          </div>
        </div>
        <div className="flex w-full flex-col items-start gap-3 xl:flex-row xl:gap-6 xl:px-16">
          <div className="flex w-full flex-col items-start justify-center gap-6 xl:flex-1 xl:flex-row xl:items-center xl:justify-start xl:gap-6">
            {PLANS.map((entry) => (
              <Plan key={entry.plan} {...entry} />
            ))}
          </div>
        </div>
      </section>
    </main>
  )
}
