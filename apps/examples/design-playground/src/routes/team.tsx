import {Globe} from 'lucide-react'
import type {ComponentProps} from 'react'
import {Badge} from '@/components/ui/badge'
import {createFileRoute} from '@tanstack/react-router'

export const Route = createFileRoute('/team')({component: Team})

const PILL = 'rounded-[60.21px_/_62.15px]'
const SLAB = 'rounded-[60.21px_/_41.43px]'

const MEMBERS = [
  {
    name: 'Logan Dang',
    role: 'WordPress Developer',
    tint: 'bg-[#4928fd]',
    blocks: [`h-[168px] ${PILL}`, `h-[168px] ${PILL}`],
  },
  {
    name: 'Ana Belić',
    role: 'Social Media Specialist',
    tint: 'bg-[#ffaf68]',
    blocks: ['h-[335.7px] rounded-t-[135px]'],
  },
  {
    name: 'Brian Hanley',
    role: 'Product Designer',
    tint: 'bg-[#f6e683]',
    blocks: ['h-[336px] rounded-full'],
  },
  {
    name: 'Darko Stanković',
    role: 'UI Designer',
    tint: 'bg-[#31bff3]',
    blocks: [`h-[112px] ${SLAB}`, `h-[112px] ${SLAB}`, `h-[112px] ${SLAB}`],
  },
]

function LinkedinIcon({className}: {className?: string}) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={0.833333}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10.6666 5.33337C11.7275 5.33337 12.7449 5.7548 13.495 6.50495C14.2452 7.25509 14.6666 8.27251 14.6666 9.33337V14H11.9999V9.33337C11.9999 8.97975 11.8594 8.64061 11.6094 8.39057C11.3593 8.14052 11.0202 8.00004 10.6666 8.00004C10.313 8.00004 9.97382 8.14052 9.72378 8.39057C9.47373 8.64061 9.33325 8.97975 9.33325 9.33337V14H6.66658V9.33337C6.66658 8.27251 7.08801 7.25509 7.83816 6.50495C8.5883 5.7548 9.60572 5.33337 10.6666 5.33337ZM1.33325 6.00004H3.99992V14H1.33325V6.00004ZM3.99992 2.66671C3.99992 3.40309 3.40296 4.00004 2.66659 4.00004C1.93021 4.00004 1.33325 3.40309 1.33325 2.66671C1.33325 1.93033 1.93021 1.33337 2.66659 1.33337C3.40296 1.33337 3.99992 1.93033 3.99992 2.66671Z" />
    </svg>
  )
}

function Member({name, role, tint, blocks, ...rest}: (typeof MEMBERS)[number] & ComponentProps<'div'>) {
  return (
    <div {...rest} className="flex flex-1 flex-col gap-6">
      <div className="flex w-full flex-col">
        {blocks.map((block, index) => (
          <div key={index} className={`w-full ${tint} ${block}`} />
        ))}
      </div>
      <div className="flex w-full flex-col items-center justify-center gap-4">
        <div className="flex w-full flex-col items-center gap-2">
          <span className="text-2xl font-medium tracking-[-1px] text-foreground">{name}</span>
          <span className="text-sm text-muted-foreground">{role}</span>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="#"
            aria-label={`${name} on the web`}
            className="flex items-center justify-center rounded-full p-2 text-foreground"
          >
            <Globe className="size-4" strokeWidth={1.25} />
          </a>
          <a
            href="#"
            aria-label={`${name} on LinkedIn`}
            className="flex items-center justify-center rounded-full p-2 text-foreground"
          >
            <LinkedinIcon className="size-4" />
          </a>
        </div>
      </div>
    </div>
  )
}

function Team() {
  return (
    <main className="flex w-full flex-col items-center bg-background">
      <section className="flex w-full flex-col items-center gap-16 px-20 py-24">
        <div className="flex w-full flex-col gap-4 px-16">
          <div className="flex items-center justify-center gap-3">
            <Badge variant="outline" className="px-3 py-1 text-sm">
              Team
            </Badge>
          </div>
          <div className="flex w-full flex-col items-center gap-1">
            <h1 className="w-[524px] text-center text-5xl font-medium tracking-[-1px] text-foreground">
              Meet the creative minds behind our success
            </h1>
          </div>
        </div>
        <div className="flex w-full items-center gap-6 px-16">
          {MEMBERS.map((member) => (
            <Member key={member.name} {...member} />
          ))}
        </div>
      </section>
    </main>
  )
}
