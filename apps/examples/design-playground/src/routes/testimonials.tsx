import {useState} from 'react'
import {createFileRoute} from '@tanstack/react-router'
import {ArrowLeft, ArrowRight} from 'lucide-react'
import {Badge} from '@/components/ui/badge'
import {Logo51, Logo55, Logo8, LogoLeaf, LogoSpiral} from '@/components/logos'

export const Route = createFileRoute('/testimonials')({component: Testimonials})

const TESTIMONIALS = [
  {
    quote:
      'Shadcn Space replaced messy UI kits and half-baked templates. Today our dashboards look premium, scale beautifully, and our team focuses on real features instead of design debt.',
    name: 'Walter Dutcher',
    role: 'CTO',
  },
  {
    quote:
      'We shipped our marketing site and our product shell from the same set of parts. Nothing drifted, nothing had to be redrawn, and the handover to engineering took an afternoon.',
    name: 'Mira Olsen',
    role: 'Head of Product',
  },
  {
    quote:
      'The system gave us a vocabulary the whole company uses. Designers, engineers and writers argue about the work now, not about which grey a card should be.',
    name: 'Tomás Beckett',
    role: 'Design Director',
  },
]

const LOGOS = [Logo55, LogoSpiral, Logo51, Logo8, LogoLeaf]

const STEP =
  'inline-flex aspect-square items-center justify-center rounded-full border border-border bg-background px-3 text-foreground shadow-xs lg:px-4'

function QuoteMark() {
  return (
    <span className="flex shrink-0 items-center py-1 text-3xl text-muted-foreground opacity-60 lg:text-4xl">
      <svg viewBox="0 0 52 36" fill="none" aria-hidden="true" className="h-[1em] w-auto">
        <path
          d="M47.7176 0H36.7059L29.3647 14.4V36H51.3882V14.4H40.3765L47.7176 0ZM18.3529 0H7.34118L0 14.4V36H22.0235V14.4H11.0118L18.3529 0Z"
          stroke="currentColor"
          strokeWidth="2"
        />
      </svg>
    </span>
  )
}

export function Testimonials({as: Tag = 'main'}: {as?: 'main' | 'div'}) {
  const [index, setIndex] = useState(0)
  const step = (direction: number) => setIndex((at) => (at + direction + TESTIMONIALS.length) % TESTIMONIALS.length)
  const showing = TESTIMONIALS[index]

  return (
    <Tag className="flex w-full flex-col items-center bg-background">
      <section
        aria-labelledby="testimonials-title"
        className="flex w-full flex-col items-center gap-8 px-4 py-12 lg:gap-12 lg:p-20"
      >
        <div className="flex w-full flex-col items-center justify-center lg:px-16">
          <div className="flex w-full items-start justify-between gap-6 lg:items-center">
            <div className="flex flex-col items-start gap-3">
              <Badge className="gap-1.5 px-3 py-1 text-sm font-normal">Testimonials</Badge>
              <h1
                id="testimonials-title"
                className="-tracking-[1px] text-2xl font-medium text-card-foreground lg:text-5xl"
              >
                Success Stories
              </h1>
            </div>
            <div className="flex shrink-0 items-center justify-end gap-3 text-base lg:gap-5">
              <div className="flex items-center gap-3 lg:gap-4">
                <button
                  type="button"
                  onClick={() => step(-1)}
                  aria-controls="testimonial"
                  aria-label="Previous testimonial"
                  className={STEP}
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => step(1)}
                  aria-controls="testimonial"
                  aria-label="Next testimonial"
                  className={STEP}
                >
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
        <div className="flex w-full flex-col gap-12 lg:gap-8">
          <div className="flex w-full flex-col gap-6 lg:flex-row lg:px-16">
            <article
              id="testimonial"
              aria-live="polite"
              className="flex w-full grow flex-col justify-center gap-6 lg:flex-row lg:items-center"
            >
              <blockquote className="flex flex-col items-start gap-6 lg:flex-row lg:basis-2/3 lg:gap-10 lg:pr-12">
                <QuoteMark />
                <div className="flex grow flex-col justify-center gap-8 lg:justify-end lg:gap-12">
                  <p className="text-xl/[1.5] text-muted-foreground lg:-tracking-[1px] lg:text-4xl">{showing.quote}</p>
                  <footer className="flex flex-col items-start gap-0.5">
                    <span className="text-base font-medium text-card-foreground">{showing.name}</span>
                    <span className="text-sm text-muted-foreground">{showing.role}</span>
                  </footer>
                </div>
              </blockquote>
              <div className="aspect-[343/310] rounded-[12px] bg-muted lg:aspect-square lg:basis-1/3" />
            </article>
          </div>
          <div className="flex w-full gap-6 lg:px-16">
            <div className="flex w-full grow flex-col items-center gap-6 border-t border-border pt-12">
              <p className="text-center text-base text-muted-foreground">
                More than 12,000 businesses delight their customers with Shadcn Space
              </p>
              <div className="flex w-full items-center gap-6 overflow-x-auto py-4 text-base text-muted-foreground [scrollbar-width:none] lg:justify-between lg:px-10">
                {LOGOS.map((Mark, position) => (
                  <Mark key={position} className="h-[2em] w-auto shrink-0" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </Tag>
  )
}
