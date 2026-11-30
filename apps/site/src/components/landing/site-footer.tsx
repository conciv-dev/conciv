import {Link} from '@tanstack/react-router'
import {ConcivLockup} from '@internal/brand-react'
import {GitHubStarLink} from './github-star-link'
import {repoUrl} from '@/lib/shared'

const PRODUCT = [
  {label: 'Docs', splat: ''},
  {label: 'Getting started', splat: 'getting-started'},
  {label: 'Configuration', splat: 'reference/configuration'},
  {label: 'Troubleshooting', splat: 'reference/troubleshooting'},
]

const COMMUNITY = [
  {label: 'Issues', href: `${repoUrl}/issues`},
  {label: 'Releases', href: `${repoUrl}/releases`},
]

const INSTALL = [
  {label: 'npm: @conciv/it', href: 'https://www.npmjs.com/package/@conciv/it'},
  {label: 'Example app', href: `${repoUrl}/tree/main/apps/examples/tanstack-start`},
]

const LINK_CLASS = 'mb-2.5 block text-[13.5px] text-foreground/85 transition-colors hover:text-foreground'

function ColumnHeading({title}: {title: string}) {
  return (
    <p className="mb-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
      {title}
    </p>
  )
}

function DocsColumn() {
  return (
    <div>
      <ColumnHeading title="Product" />
      {PRODUCT.map((link) => (
        <Link key={link.label} to="/docs/$" params={{_splat: link.splat}} className={LINK_CLASS}>
          {link.label}
        </Link>
      ))}
    </div>
  )
}

function Column({title, links}: {title: string; links: {label: string; href: string}[]}) {
  return (
    <div>
      <ColumnHeading title={title} />
      {links.map((link) => (
        <a key={link.label} href={link.href} className={LINK_CLASS}>
          {link.label}
        </a>
      ))}
    </div>
  )
}

function CommunityColumn() {
  return (
    <div>
      <ColumnHeading title="Community" />
      <GitHubStarLink className={LINK_CLASS} />
      {COMMUNITY.map((link) => (
        <a key={link.label} href={link.href} className={LINK_CLASS}>
          {link.label}
        </a>
      ))}
      <Link to="/brand" className={LINK_CLASS}>
        Brand assets
      </Link>
    </div>
  )
}

export function SiteFooter() {
  return (
    <footer className="od-footer dark relative overflow-hidden text-foreground">
      <iframe
        src="/radiant/ink-dissolve.html"
        title=""
        aria-hidden
        tabIndex={-1}
        sandbox="allow-scripts"
        className="od-footer-shader pointer-events-none absolute inset-0 size-full border-0 opacity-25 [mask-image:linear-gradient(200deg,transparent_35%,#000_78%)]"
      />
      <div className="relative mx-auto grid max-w-[1180px] gap-10 px-8 pb-10 pt-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <ConcivLockup className="h-7 w-auto" />
          <p className="mt-2.5 max-w-[30ch] text-[13px] text-muted-foreground">
            An AI dev agent that lives inside your running app. Dev-only, open source, harness-agnostic.
          </p>
        </div>
        <DocsColumn />
        <CommunityColumn />
        <Column title="Install" links={INSTALL} />
      </div>
      <div className="relative border-t">
        <div className="mx-auto flex max-w-[1180px] justify-between px-8 py-[18px] font-mono text-[11.5px] font-medium text-muted-foreground">
          <span>MIT © conciv</span>
          <span className="text-primary">beta</span>
        </div>
      </div>
    </footer>
  )
}
