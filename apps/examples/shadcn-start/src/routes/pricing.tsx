import {createFileRoute} from '@tanstack/react-router'
import {Check} from 'lucide-react'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {Card, CardContent, CardFooter, CardHeader, CardDescription, CardTitle} from '@/components/ui/card'
import {Separator} from '@/components/ui/separator'

export const Route = createFileRoute('/pricing')({component: PricingPage})

const PLANS = [
  {
    name: 'Starter',
    price: '$29',
    blurb: 'One designer, one request at a time, for a team finding its shape.',
    highlights: ['Brand kit', 'Landing pages', 'Email support', 'Figma handoff', 'Two revisions'],
    features: ['1 active request', 'Mid-level designer', '48-hour turnaround', 'Monthly analytics'],
  },
  {
    name: 'Growth',
    price: '$79',
    blurb: 'Two parallel requests and a senior eye on everything that ships.',
    highlights: [
      'Brand kit',
      'Landing pages',
      'Design system',
      'Motion',
      'SEO audit',
      'Slack channel',
      'Unlimited revisions',
    ],
    features: ['2 active requests', 'Senior designer', '24-hour turnaround', 'Weekly analytics'],
  },
  {
    name: 'Scale',
    price: '$149',
    blurb: 'A standing design team for companies shipping every week.',
    highlights: [
      'Brand kit',
      'Landing pages',
      'Design system',
      'Motion',
      'SEO audit',
      'Slack channel',
      'Illustration',
      'Research calls',
      'Quarterly roadmap',
    ],
    features: ['4 active requests', 'Design lead', 'Same-day turnaround', 'Live dashboard'],
  },
]

function Plan({plan}: {plan: (typeof PLANS)[number]}) {
  return (
    <Card className="rounded-xl">
      <CardHeader>
        <CardTitle>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className="text-xl leading-7 font-medium">{plan.name}</span>
            <span className="flex items-baseline gap-1">
              <span className="text-[40px] leading-12 font-semibold tracking-tight">{plan.price}</span>
              <span className="text-sm leading-6 font-normal text-muted-foreground">/month</span>
            </span>
          </div>
        </CardTitle>
        <CardDescription>{plan.blurb}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {plan.highlights.map((highlight) => (
            <Badge key={highlight} variant="secondary">
              {highlight}
            </Badge>
          ))}
        </div>
        <Separator className="my-6" />
        <ul className="flex flex-col gap-3">
          {plan.features.map((feature) => (
            <li key={feature} className="flex items-start gap-2">
              <Check className="mt-1 size-4 shrink-0" />
              <span className="text-sm leading-6">{feature}</span>
            </li>
          ))}
        </ul>
      </CardContent>
      <CardFooter>
        <Button className="h-auto w-full rounded-full py-3.5">Start with {plan.name}</Button>
      </CardFooter>
    </Card>
  )
}

function PricingPage() {
  return (
    <section className="mx-auto w-full max-w-6xl px-6 py-20">
      <header>
        <div className="flex items-center justify-center">
          <Badge variant="secondary">Pricing</Badge>
        </div>
        <h1 className="mx-auto mt-4 max-w-md text-center text-[40px] leading-12 font-semibold tracking-tight">
          Pick the plan that fits your start-up
        </h1>
      </header>
      <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
        {PLANS.map((plan) => (
          <Plan key={plan.name} plan={plan} />
        ))}
      </div>
    </section>
  )
}
