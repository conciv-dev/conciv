import {createFileRoute} from '@tanstack/react-router'
import {ArrowUpRight, Menu} from 'lucide-react'
import {Button} from '@/components/ui/button'

export const Route = createFileRoute('/navbar')({component: NavbarRoute})

const LINK = 'rounded-full px-4 py-2 text-sm font-medium text-muted-foreground'
const CURRENT =
  'rounded-full inset-ring-1 inset-ring-border bg-background px-4 py-2 text-sm font-medium text-foreground shadow-xs'

const LINKS = [
  {label: 'About us', current: true},
  {label: 'Services', current: false},
  {label: 'Work', current: false},
  {label: 'Team', current: false},
  {label: 'Pricing', current: false},
  {label: 'Awards', current: false},
]

function NavbarRoute() {
  return (
    <header className="flex w-full items-center justify-between bg-background px-4 pt-4 pb-5 xl:px-20 xl:py-5">
      <div className="flex flex-1 items-center justify-between xl:px-16">
        <a href="#" aria-label="shadcnspace home">
          <img src="/navbar/logo.svg" width={147} height={40} alt="shadcnspace" />
        </a>
        <nav aria-label="Main" className="hidden items-center gap-0.5 rounded-full bg-muted p-0.5 xl:flex">
          {LINKS.map(({label, current}) => (
            <a key={label} href="#" aria-current={current ? 'page' : undefined} className={current ? CURRENT : LINK}>
              <span>{label}</span>
            </a>
          ))}
        </nav>
        <a
          href="#"
          className="hidden items-center gap-3 rounded-full bg-primary py-1 pr-1 pl-5 text-sm font-medium text-primary-foreground xl:flex"
        >
          Let’s Collaborate
          <span className="flex items-center justify-center rounded-full bg-background p-2">
            <ArrowUpRight className="size-4 text-foreground" strokeWidth={2.25} />
          </span>
        </a>
        <Button variant="outline" size="icon" className="rounded-full xl:hidden" aria-label="Open menu">
          <Menu className="text-foreground" />
        </Button>
      </div>
    </header>
  )
}
