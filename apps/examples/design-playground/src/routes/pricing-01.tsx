import {createFileRoute} from '@tanstack/react-router'
import {ArrowUpRight, Check} from 'lucide-react'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {Separator} from '@/components/ui/separator'

export const Route = createFileRoute('/pricing-01')({component: PricingOne})

const BLURB = 'For companies who need design support. One request at a time'

const PLANS = [
  {
    name: 'Starter',
    tint: 'bg-blue-500/10',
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
    name: 'Pro',
    tint: 'bg-teal-400/20',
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

function Plan({plan}: {plan: (typeof PLANS)[number]}) {
  return (
    <div className={`flex w-full flex-1 flex-col items-start rounded-xl p-8 lg:p-10 ${plan.tint}`}>
      <div className="flex w-full flex-col gap-6 lg:flex-row lg:items-start lg:gap-10">
        <div className="flex w-full flex-col gap-6 lg:w-[228px] lg:shrink-0 lg:justify-between lg:self-stretch">
          <div className="flex flex-col gap-3">
            <Badge className="px-3 py-1 text-sm font-normal">{plan.name}</Badge>
            <p className="text-sm leading-5 text-muted-foreground">{BLURB}</p>
          </div>
          <div className="flex flex-col gap-4">
            <div className="flex items-end gap-1">
              <span className="text-4xl leading-10 font-semibold tracking-[-1px] lg:text-5xl lg:leading-12">
                {plan.price}
              </span>
              <span className="pb-1 text-base leading-6 text-muted-foreground">/month</span>
            </div>
            <Button
              variant="outline"
              className="h-12 w-fit gap-4 rounded-full border-transparent py-1 pr-1 pl-5 shadow-[0px_1px_1px_0px_#0000000d]"
            >
              Let&rsquo;s Collaborate
              <span className="flex size-10 items-center justify-center rounded-full bg-foreground">
                <ArrowUpRight className="size-4 text-background" />
              </span>
            </Button>
          </div>
        </div>
        <Separator className="lg:hidden" />
        <Separator orientation="vertical" className="hidden lg:block lg:self-stretch" />
        <div className="flex w-full flex-col gap-3 lg:h-60 lg:flex-1">
          <h2 className="text-xl leading-[30px] font-medium">Features</h2>
          <ul className="flex flex-col gap-3">
            {plan.features.map((feature) => (
              <li key={feature} className="flex items-center gap-2">
                <Check className="size-4 shrink-0" />
                <span className="text-base leading-6">{feature}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

function PricingOne() {
  return (
    <section className="flex w-full flex-col items-center overflow-clip bg-background">
      <div className="flex w-full flex-col items-center gap-8 px-4 py-8 lg:gap-12 lg:p-20">
        <header className="flex w-full flex-col items-center gap-4 lg:px-16">
          <Badge variant="outline" className="px-3 py-1 text-sm font-normal">
            Pricing
          </Badge>
          <h1 className="text-center text-3xl leading-9 font-medium tracking-[-1px] lg:w-[368px] lg:text-5xl lg:leading-12">
            Pick the plan that
            <br />
            fits your start-up
          </h1>
        </header>
        <div className="flex w-full flex-col gap-6 lg:flex-row lg:items-center lg:px-16">
          {PLANS.map((plan) => (
            <Plan key={plan.name} plan={plan} />
          ))}
        </div>
      </div>
    </section>
  )
}
