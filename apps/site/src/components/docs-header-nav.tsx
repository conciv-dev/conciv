import {ChevronDown} from 'lucide-react'
import {Link, linkOptions, useLocation, useRouter} from '@tanstack/react-router'
import {Popover, PopoverContent, PopoverTrigger} from 'fumadocs-ui/components/ui/popover'
import {isLinkItemActive, type LinkItemType} from 'fumadocs-ui/layouts/shared'
import {repoUrl} from '@/lib/shared'
import {QuickstartDialog} from './quickstart-dialog'
import {ThemeToggle} from './landing/theme-toggle'
import {SoundToggle} from './landing/sound-toggle'
import {GitHubStarLink} from './landing/github-star-link'

const docs = linkOptions({to: '/docs/$', params: {_splat: ''}})
const plugins = linkOptions({to: '/docs/$', params: {_splat: 'plugins'}})
const comparison = linkOptions({to: '/docs/$', params: {_splat: 'comparison'}})
const changelogUrl = `${repoUrl}/releases`

const sections = [
  {text: 'Docs', link: docs},
  {text: 'Plugins', link: plugins},
  {text: 'Comparison', link: comparison},
]

const more = [
  {text: 'llms.txt', link: linkOptions({to: '/llms.txt'})},
  {text: 'llms-full.txt', link: linkOptions({to: '/llms-full.txt'})},
]

export function useDocsMenuLinks(): LinkItemType[] {
  const router = useRouter()
  return [
    {type: 'custom', on: 'menu', children: <QuickstartDialog className="mt-2 w-full" />},
    {text: 'Docs', url: router.buildLocation(docs).href, active: 'nested-url', on: 'menu'},
    {text: 'Changelog', url: changelogUrl, external: true, on: 'menu'},
    {
      type: 'menu',
      on: 'menu',
      text: 'More',
      items: more.map((item) => ({text: item.text, url: router.buildLocation(item.link).href, external: true})),
    },
  ]
}

const linkClass =
  'relative inline-flex h-14 items-center text-sm whitespace-nowrap text-fd-muted-foreground transition-colors hover:text-fd-foreground data-[active=true]:text-fd-primary data-[active=true]:after:absolute data-[active=true]:after:inset-x-0 data-[active=true]:after:bottom-0 data-[active=true]:after:h-0.5 data-[active=true]:after:bg-fd-primary'

function MoreMenu() {
  return (
    <Popover>
      <PopoverTrigger className="group inline-flex h-14 items-center gap-1 text-sm text-fd-muted-foreground transition-colors hover:text-fd-foreground data-[state=open]:text-fd-foreground">
        More
        <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
      </PopoverTrigger>
      <PopoverContent align="start" className="flex min-w-44 flex-col p-1">
        {more.map((item) => (
          <Link
            key={item.text}
            {...item.link}
            reloadDocument
            target="_blank"
            rel="noreferrer noopener"
            className="rounded-md px-2.5 py-2 text-sm text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
          >
            {item.text}
          </Link>
        ))}
      </PopoverContent>
    </Popover>
  )
}

export function DocsHeaderNav() {
  const router = useRouter()
  const {pathname} = useLocation()
  const active =
    sections
      .slice(1)
      .find((section) =>
        isLinkItemActive(
          {text: section.text, url: router.buildLocation(section.link).href, active: 'nested-url'},
          pathname,
        ),
      )?.link ?? docs

  return (
    <nav aria-label="Docs sections" className="flex items-center gap-6 ps-8 max-lg:hidden">
      {sections.map((section) => (
        <Link
          key={section.text}
          {...section.link}
          activeOptions={{exact: true}}
          data-active={section.link === active}
          className={linkClass}
        >
          {section.text}
        </Link>
      ))}
      <a href={changelogUrl} target="_blank" rel="noreferrer noopener" className={linkClass}>
        Changelog
      </a>
      <MoreMenu />
    </nav>
  )
}

export function DocsHeaderActions() {
  return (
    <div className="flex items-center gap-2">
      <GitHubStarLink compact className="text-fd-muted-foreground hover:text-fd-foreground" />
      <SoundToggle className="text-fd-muted-foreground hover:text-fd-foreground" />
      <ThemeToggle className="text-fd-muted-foreground hover:text-fd-foreground" />
      <QuickstartDialog className="max-md:hidden" />
    </div>
  )
}
