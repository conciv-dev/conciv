import {createFileRoute} from '@tanstack/react-router'
import {Plus, X} from 'lucide-react'
import {Badge} from '@/components/ui/badge'

export const Route = createFileRoute('/faq')({component: Faq})

const ITEMS = [
  {
    question: 'What services does Shadcn Space offer?',
    answer:
      'We design and build digital products end to end: brand and identity, product and marketing sites, design systems, and the front-end engineering that ships them.',
  },
  {
    question: 'How long does a typical project take?',
    answer:
      'A focused marketing site runs four to six weeks. A product with a design system behind it runs eight to twelve. We scope the first milestone before anything else starts.',
  },
  {
    question: 'How is pricing structured at Awake Agency?',
    answer:
      'Projects are quoted as a fixed scope with milestone payments. Ongoing work runs on a monthly retainer sized to the number of streams you need in flight.',
  },
  {
    question: 'Do you offer ongoing support after project completion?',
    answer:
      'Absolutely! We offer comprehensive post-launch support to ensure a seamless implementation and provide ongoing maintenance packages tailored to clients who need regular updates or technical assistance. Our commitment doesn’t end at launch — we’re here to help you every step of the way.',
    open: true,
  },
  {
    question: 'How often will I receive updates on my project?',
    answer:
      'You get a written update every week and a live walkthrough at the end of each milestone. The working build is shared from day one, so nothing lands as a surprise.',
  },
  {
    question: 'How do I get started with Awake Agency?',
    answer:
      'Send us a note about what you are building. We reply within two working days with a short call, and leave that call with a scoped first milestone.',
  },
]

function Item({question, answer, open}: (typeof ITEMS)[number]) {
  return (
    <details
      name="faq"
      open={open}
      className="group grid grid-cols-[1fr_auto] gap-x-4 rounded-[12px] border border-border p-6 open:gap-x-6 open:gap-y-4 open:bg-secondary md:gap-x-6 md:open:gap-y-3 [&::details-content]:col-span-2 md:[&::details-content]:col-span-1"
    >
      <summary className="col-span-2 grid cursor-pointer list-none grid-cols-subgrid items-center group-open:items-start [&::-webkit-details-marker]:hidden">
        <h3 className="text-xl leading-[1.5] font-medium text-foreground">{question}</h3>
        <Plus className="size-6 shrink-0 text-muted-foreground group-open:hidden" aria-hidden="true" />
        <X className="hidden size-6 shrink-0 text-muted-foreground group-open:block" aria-hidden="true" />
      </summary>
      <p className="text-base text-muted-foreground">{answer}</p>
    </details>
  )
}

export function Faq({as: Tag = 'main'}: {as?: 'main' | 'div'}) {
  return (
    <Tag className="flex w-full flex-col items-center bg-background">
      <section className="flex w-full flex-col items-center gap-8 px-4 py-8 md:gap-16 md:px-20 md:py-24">
        <div className="flex w-full flex-col gap-4 md:px-16">
          <div className="flex items-center justify-center gap-3">
            <Badge variant="outline" className="bg-background px-3 py-1 text-sm font-normal">
              FAQs
            </Badge>
          </div>
          <div className="flex w-full flex-col items-center justify-center gap-1">
            <h1 className="text-center text-3xl font-medium tracking-[-1px] text-balance text-foreground">
              Got questions? We’ve got answers ready
            </h1>
          </div>
        </div>
        <div className="flex w-full flex-col gap-6 md:px-16">
          {ITEMS.map((item) => (
            <Item key={item.question} {...item} />
          ))}
        </div>
      </section>
    </Tag>
  )
}
