import {createFileRoute} from '@tanstack/react-router'
import {Check} from 'lucide-react'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {Card} from '@/components/ui/card'
import {Separator} from '@/components/ui/separator'

export const Route = createFileRoute('/')({component: Pricing})

const PLANS = [
  {
    name: 'Standard',
    price: '$2500',
    blurb: 'For companies who need design support. One request at a time',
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
    price: '$3800',
    blurb: 'For companies who need design support. One request at a time',
    features: [
      'Design Updates',
      'Senior Designer',
      'SEO Optimization',
      'Weekly Analytics',
      '4x Calls per Month',
      'License free Assets',
    ],
  },
]

function Plan({plan}: {plan: (typeof PLANS)[number]}) {
  return (
    <Card className="gap-0 rounded-xl p-10">
      <div className="flex gap-10">
        <div className="flex w-57 flex-col justify-between">
          <div>
            <Badge variant="secondary">{plan.name}</Badge>
            <p className="mt-3 text-sm leading-5 text-muted-foreground">{plan.blurb}</p>
          </div>
          <div>
            <div className="flex items-baseline gap-1">
              <span className="text-[40px] leading-12 font-semibold tracking-tight">{plan.price}</span>
              <span className="text-sm leading-6 text-muted-foreground">/month</span>
            </div>
            <Button className="mt-4 h-auto rounded-full py-3.5">Get started</Button>
          </div>
        </div>
        <Separator orientation="vertical" className="self-stretch" />
        <div className="w-44">
          <h2 className="text-lg leading-7 font-medium">Features</h2>
          <ul className="mt-2.5 flex flex-col gap-3">
            {plan.features.map((feature) => (
              <li key={feature} className="flex items-start gap-2">
                <Check className="mt-1 size-4 shrink-0" />
                <span className="text-sm leading-6">{feature}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  )
}

function Pricing() {
  return (
    <section className="w-full px-20 py-20">
      <header className="mx-auto w-full max-w-6xl">
        <div className="flex items-center justify-center">
          <Badge variant="secondary">Pricing</Badge>
        </div>
        <h1 className="mx-auto mt-4 text-center text-[40px] leading-12 font-semibold tracking-tight">
          Pick the plan that
          <br />
          fits your start-up
        </h1>
      </header>
      <div className="mx-auto mt-12 grid w-full max-w-6xl grid-cols-2 gap-6">
        {PLANS.map((plan) => (
          <Plan key={plan.name} plan={plan} />
        ))}
      </div>
    </section>
  )
}
