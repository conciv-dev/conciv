import {createFileRoute} from '@tanstack/react-router'
import {
  AppWindowMac,
  Box,
  ChartColumnBig,
  Check,
  CirclePlay,
  Command,
  Diamond,
  Presentation,
  Route as RouteIcon,
  ShieldCheck,
  WandSparkles,
} from 'lucide-react'
import {Badge} from '@/components/ui/badge'
import {Card} from '@/components/ui/card'

export const Route = createFileRoute('/bento')({component: Bento})

const PANEL = 'relative overflow-hidden bg-secondary aspect-[343/240] lg:aspect-[368/270]'
const WINDOW = 'flex flex-col overflow-hidden rounded-[8px] border bg-background'
const DOTS = ['bg-[#f6424e]', 'bg-[#ffc551]', 'bg-[#158348]']

const CHECKS = [
  {icon: RouteIcon, label: 'Breadcrumb component', width: 'w-[86%]'},
  {icon: CirclePlay, label: 'Animated component', width: 'w-full'},
  {icon: Diamond, label: 'UI components', width: 'w-[86%]'},
]

const BUBBLES = [
  {icon: ChartColumnBig, at: 'left-[11%] top-[31%]', size: 'size-5 lg:size-8'},
  {icon: Presentation, at: 'left-[28%] top-[27%]', size: 'size-3 lg:size-5'},
  {icon: WandSparkles, at: 'left-[32%] top-[71%]', size: 'size-5 lg:size-8'},
  {icon: Box, at: 'left-[13%] top-[69%]', size: 'size-3 lg:size-5'},
  {icon: AppWindowMac, at: 'left-[70%] top-[26%]', size: 'size-5 lg:size-8'},
  {icon: Command, at: 'left-[85%] top-[43%]', size: 'size-3.5 lg:size-6'},
  {icon: ShieldCheck, at: 'left-[78%] top-[76%]', size: 'size-5 lg:size-9'},
]

const CODE = `// Imports
import mongoose, { Schema } from 'untitled'

// Collection name
export const collection = 'Design'|

// Schema
const schema = new Schema({
  name: {
    type: String,
    required: true
  },
  description: {
    type: String
  }
}, {timestamps: true})

// Model
export default untitled.model(collection, schema, collection)`

const GUTTER = Array.from({length: 21}, (_, i) => String(i + 1)).join('\n')

function Feature({
  title,
  body,
  className,
  panelClassName,
  children,
}: {
  title: string
  body: string
  className?: string
  panelClassName?: string
  children: React.ReactNode
}) {
  return (
    <Card className={`gap-0 overflow-hidden rounded-[12px] p-0 shadow-none ${className ?? ''}`}>
      <div className={`${PANEL} ${panelClassName ?? ''}`}>{children}</div>
      <div className="flex flex-col gap-3 border-t p-6 lg:p-8">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-xl leading-[1.5] font-medium text-card-foreground">{title}</h3>
          <p className="text-base leading-[1.5] text-muted-foreground">{body}</p>
        </div>
      </div>
    </Card>
  )
}

function MiniApp({className, dir}: {className: string; dir?: 'rtl'}) {
  return (
    <div dir={dir} className={`${WINDOW} absolute aspect-[222/151] w-3/5 ${className}`}>
      <div className="flex flex-col justify-center bg-secondary px-2 py-2 [border-bottom:0.75px_solid_var(--border)]">
        <div className="flex gap-0.5">
          {DOTS.map((dot) => (
            <span key={dot} className={`size-1 rounded-full ${dot}`} />
          ))}
        </div>
      </div>
      <div className="flex grow">
        <div className="flex flex-col gap-2 p-2 [border-inline-end:0.5px_solid_var(--border)]">
          <div className="flex items-center gap-0.5">
            <span className="size-1.5 rounded-full bg-[#5d87ff]" />
            <span className="h-0.5 w-3 rounded-full bg-[#5d87ff]" />
          </div>
          <div className="flex flex-col gap-0.5">
            {Array.from({length: 10}, (_, i) => (
              <span key={i} className={`h-0.5 w-4 rounded-full ${i === 0 ? 'bg-[#5d87ff]' : 'bg-foreground'}`} />
            ))}
          </div>
        </div>
        <div className="flex grow flex-col gap-2 p-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-0.5">
              <span className="size-2 rounded-full bg-foreground/20" />
              <div className="flex flex-col [font-family:'Plus_Jakarta_Sans',var(--font-sans)]">
                <span className="text-[4px] leading-tight font-semibold text-card-foreground">
                  Welcome back! John 👋
                </span>
                <span className="text-[3.5px] leading-tight text-muted-foreground">Check your reports</span>
              </div>
            </div>
            <div className="flex gap-0.5">
              <span className="size-1 rounded-full bg-foreground/10" />
              <span className="size-1 rounded-full bg-foreground/10" />
              <span className="size-1 rounded-full bg-[#5d87ff]" />
            </div>
          </div>
          <div className="grow rounded-[2px] bg-foreground/10" />
        </div>
      </div>
    </div>
  )
}

export function Bento({as: Tag = 'main'}: {as?: 'main' | 'div'}) {
  return (
    <Tag className="flex flex-col items-center bg-background">
      <section className="flex w-full flex-col items-center gap-8 px-4 py-8 lg:gap-12 lg:p-20">
        <div className="flex w-full flex-col gap-4 lg:px-16">
          <div className="flex items-center justify-center gap-3">
            <Badge variant="outline" className="bg-background px-3 py-1 text-sm font-normal">
              Bento Grid Features
            </Badge>
          </div>
          <div className="flex flex-col items-center gap-1 lg:gap-0">
            <h2 className="text-center text-3xl leading-[1.2] text-balance font-medium -tracking-[1px] text-card-foreground lg:text-5xl lg:leading-none">
              Beautifully and well balanced bento grid design section
            </h2>
          </div>
        </div>
        <div className="flex w-full lg:px-16">
          <div className="flex grow flex-col gap-6">
            <div className="grid gap-6 lg:grid-cols-3">
              <Feature
                panelClassName="flex items-center justify-center"
                title="Awesome Tailwind components"
                body="A collection of custom-built, highly flexible Tailwind CSS components"
              >
                <div className="flex w-11/12 flex-col items-center gap-3">
                  {CHECKS.map(({icon: Icon, label, width}) => (
                    <div
                      key={label}
                      className={`flex items-center justify-between rounded-[12px] border bg-background px-4 py-3 ${width}`}
                    >
                      <div className="flex items-center gap-3">
                        <Icon className="size-5 shrink-0 text-foreground" strokeWidth={1.25} />
                        <span className="text-sm whitespace-nowrap text-card-foreground lg:text-base">{label}</span>
                      </div>
                      <Check className="size-5 shrink-0 text-foreground" strokeWidth={1.25} />
                    </div>
                  ))}
                </div>
              </Feature>
              <Feature
                className="lg:col-span-2"
                panelClassName="lg:aspect-auto lg:grow"
                title="Beautifully crafted ui blocks"
                body="Build powerful dashboards in no time with per-built Tailwind components and layouts. Whether you’re creating admin panels, analytics dashboards, or SaaS back-ends."
              >
                <div className="flex size-full items-center justify-center">
                  <span className="inline-flex aspect-square items-center justify-center rounded-full bg-foreground p-4 font-bold text-white [font-family:'Space_Grotesk',var(--font-sans)] text-3xl leading-none -tracking-[1px] lg:p-6 lg:text-5xl">
                    sh
                  </span>
                </div>
                {BUBBLES.map(({icon: Icon, at, size}) => (
                  <span
                    key={at}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-background p-2.5 lg:p-4 ${at}`}
                  >
                    <Icon className={`${size} text-foreground`} strokeWidth={2} />
                  </span>
                ))}
              </Feature>
            </div>
            <div className="grid gap-6 lg:grid-cols-3">
              <Feature
                title="Multiple layout options"
                body="We have LTR and RTL options along with different layout options as well."
              >
                <MiniApp className="left-[8%] top-[12%]" />
                <MiniApp className="left-[33%] top-[33%]" dir="rtl" />
              </Feature>
              <Feature
                title="Well documented"
                body="A well-structured and easy-to-follow documentation your development"
              >
                <div className={`${WINDOW} absolute inset-x-4 top-6 lg:inset-x-6`}>
                  <div className="flex flex-col justify-center px-3 py-3 [border-bottom:1px_solid_var(--border)]">
                    <div className="flex gap-1">
                      {DOTS.map((dot) => (
                        <span key={dot} className={`size-2 rounded-full ${dot}`} />
                      ))}
                    </div>
                  </div>
                  <div className="flex text-xs leading-4 text-muted-foreground">
                    <pre className="bg-secondary px-3 py-3 text-right font-sans whitespace-pre [border-inline-end:0.5px_solid_var(--border)]">
                      {GUTTER}
                    </pre>
                    <pre className="p-3 font-sans whitespace-pre">{CODE}</pre>
                  </div>
                </div>
              </Feature>
              <Feature
                title="Multiple color options"
                body="Unlimited color options to match with your brand instantly and easily."
              >
                <div className="flex size-full items-center justify-center">
                  <div className="relative h-3/5 aspect-square rounded-full bg-[radial-gradient(circle,#fefffe_0%,transparent_62%),conic-gradient(from_90deg,#ff0000,#7d00ff,#00ffff,#7dff00,#ff0000)]">
                    <span className="absolute left-[14%] top-[58%] size-4 rounded-full border border-background bg-[#5f3cff]" />
                  </div>
                </div>
              </Feature>
            </div>
          </div>
        </div>
      </section>
    </Tag>
  )
}
