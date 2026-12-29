import type {LucideIcon} from 'lucide-react'
import {createFileRoute} from '@tanstack/react-router'
import {Asterisk, Box, CirclePlay, CodeXml} from 'lucide-react'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'

export const Route = createFileRoute('/features')({component: Features})

const PANEL = 'flex min-w-px flex-1 flex-col items-start gap-8 overflow-clip px-8 py-10'
const CARD = 'rounded-[12px] border border-border bg-card'
const SLOT = 'flex w-full items-center xl:min-w-px xl:flex-1'

type Entry = {icon: LucideIcon; title: string; body: string}

const BOX: Entry = {
  icon: Box,
  title: 'Streamline your international payroll.',
  body: 'Launch faster with modular tools that automate workflows, centralize data, and scale securely, helping teams build, deploy, and manage products.',
}

const CODE: Entry = {
  icon: CodeXml,
  title: 'Easily track your spend and growth analytics.',
  body: 'Power your business with real-time analytics, seamless integrations, and cloud-ready architecture designed to reduce costs, boost productivity.',
}

const PLAY: Entry = {
  icon: CirclePlay,
  title: 'Build better products in half the time.',
  body: 'All-in-one SaaS platform offering automation, collaboration, and performance monitoring so growing teams can optimize operations.',
}

function Panel({icon: Icon, title, body}: Entry) {
  return (
    <div className="flex w-full flex-col items-start gap-6">
      <Icon className="size-8 text-card-foreground" strokeWidth={1.125} aria-hidden="true" />
      <div className="flex w-full flex-col items-start gap-3">
        <h2 className="w-full text-xl leading-[1.5] font-bold text-card-foreground xl:font-semibold">{title}</h2>
        <p className="w-full text-base text-muted-foreground">{body}</p>
      </div>
    </div>
  )
}

export function Features({as: Tag = 'main'}: {as?: 'main' | 'div'}) {
  return (
    <Tag className="flex w-full flex-col items-center overflow-clip bg-background">
      <section className="flex w-full flex-col items-center gap-8 overflow-clip px-4 py-8 xl:gap-16 xl:p-20">
        <div className="flex w-full flex-col items-start gap-4 xl:items-center xl:px-16">
          <div className="flex w-full items-center justify-center">
            <Badge variant="outline" className="gap-1.5 bg-background px-3 py-1 text-sm font-normal">
              Features
            </Badge>
          </div>
          <h1 className="w-full text-center text-3xl font-semibold tracking-[-1px] text-foreground xl:text-4xl">
            Designed for Developer Flow <br className="hidden xl:inline" />
            Helping them to Get Started
          </h1>
        </div>
        <div className="flex w-full flex-col items-start gap-2 xl:flex-row xl:gap-6 xl:px-16">
          <div className="flex w-full flex-col items-start gap-4 xl:min-w-px xl:flex-1 xl:flex-row xl:items-start xl:gap-6">
            <div className={SLOT}>
              <div className={`${PANEL} ${CARD}`}>
                <Panel {...BOX} />
              </div>
            </div>
            <div className={`flex w-full flex-col items-start overflow-clip shadow-lg xl:min-w-px xl:flex-1 ${CARD}`}>
              <div className={`${PANEL} w-full border-t-4 border-card-foreground`}>
                <Panel {...CODE} />
              </div>
            </div>
            <div className={`${SLOT} rounded-[12px]`}>
              <div className={`${PANEL} ${CARD}`}>
                <Panel {...PLAY} />
              </div>
            </div>
          </div>
        </div>
        <div className="flex w-full flex-col items-start justify-center gap-5 xl:items-center">
          <div className="flex w-full items-center justify-center gap-2 xl:w-auto xl:justify-start">
            <Asterisk className="size-4 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
            <p className="min-w-px flex-1 text-sm text-muted-foreground xl:flex-none xl:whitespace-nowrap">
              Launch faster with modular designs by Shadcn Space now
            </p>
          </div>
          <Button size="lg" className="rounded-full px-5">
            Browse more block
          </Button>
        </div>
      </section>
    </Tag>
  )
}
