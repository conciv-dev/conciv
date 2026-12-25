import {createFileRoute} from '@tanstack/react-router'
import {Check, Flame} from 'lucide-react'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {Card} from '@/components/ui/card'
import {Separator} from '@/components/ui/separator'

export const Route = createFileRoute('/pricing-02')({component: PricingTwo})

const PLANS = [
  {
    name: 'Pro',
    price: '$2500',
    blurb: 'Launch your website faster with ready-to-use components, blocks and zero setup friction with us.',
    recommended: false,
    features: [
      'Access to all core Shadcn UI blocks',
      'Copy-paste ready React Tailwind code',
      'Regular library updates',
      'Commercial use license',
      'Community support & documentation',
    ],
  },
  {
    name: 'Pro Plus',
    price: '$3800',
    blurb: 'Scale with confidence using premium blocks, templates, and included strategy guidance.',
    recommended: true,
    features: [
      'Everything in Pro',
      'Premium templates & more sections',
      'Early access to new components',
      'Private Discord & priority support',
      'Monthly strategy & growth sessions',
    ],
  },
  {
    name: 'Enterprise',
    price: '$3800',
    blurb: 'Build at scale with full access, priority support, and dedicated one-on-one strategy calls.',
    recommended: false,
    features: [
      'Everything in Pro Plus',
      'Unlimited team seats',
      'Dedicated UI & integration support',
      'Custom component requests',
      'One-on-one implementation',
    ],
  },
]

function Plan({plan}: {plan: (typeof PLANS)[number]}) {
  return (
    <Card
      className={
        plan.recommended
          ? 'w-full gap-6 rounded-xl border-[3px] border-blue-500 p-8 shadow-lg lg:w-[368px] lg:gap-8'
          : 'w-full gap-6 rounded-xl p-8 shadow-none lg:w-[368px] lg:gap-8'
      }
    >
      <div className="flex w-full flex-col gap-6 lg:gap-8">
        <div className={plan.recommended ? 'flex flex-col gap-4' : 'flex flex-col gap-3'}>
          {plan.recommended ? (
            <div className="flex items-start gap-4">
              <h2 className="flex-1 text-2xl leading-8 font-medium tracking-[-1px]">{plan.name}</h2>
              <Badge className="gap-1.5 px-3 py-1 text-sm [&>svg]:size-4">
                <Flame />
                Recommend
              </Badge>
            </div>
          ) : (
            <h2 className="text-2xl leading-8 font-medium tracking-[-1px]">{plan.name}</h2>
          )}
          <p className="text-base leading-6 text-muted-foreground">{plan.blurb}</p>
        </div>
        <div className="flex items-end gap-2">
          <span className="text-4xl leading-10 font-medium tracking-[-1px] lg:text-5xl lg:leading-12">
            {plan.price}
          </span>
          <span className="pb-1 text-base leading-6 text-muted-foreground">/month</span>
        </div>
      </div>
      <Separator />
      <ul className="flex flex-col gap-4">
        {plan.features.map((feature) => (
          <li key={feature} className="flex items-center gap-3">
            <Check className="size-4 shrink-0" />
            <span className="text-base leading-6 text-muted-foreground">{feature}</span>
          </li>
        ))}
      </ul>
      <Button variant={plan.recommended ? 'default' : 'outline'} className="h-12 w-full px-6">
        Get started
      </Button>
    </Card>
  )
}

function PricingTwo() {
  return (
    <section className="flex w-full flex-col items-center overflow-clip bg-background">
      <div className="flex w-full flex-col items-center gap-8 px-4 py-12 lg:gap-12 lg:px-20 lg:pt-16 lg:pb-20">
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
        <div className="flex w-full flex-col gap-6 lg:flex-row lg:items-center lg:justify-center lg:px-16">
          {PLANS.map((plan) => (
            <Plan key={plan.name} plan={plan} />
          ))}
        </div>
      </div>
    </section>
  )
}
