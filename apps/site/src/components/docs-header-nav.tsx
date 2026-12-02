import {ChevronDown} from 'lucide-react'
import {Link, linkOptions, useParams} from '@tanstack/react-router'
import {Popover, PopoverContent, PopoverTrigger} from 'fumadocs-ui/components/ui/popover'
import type {LinkItemType} from 'fumadocs-ui/layouts/shared'
import {repoUrl} from '@/lib/shared'
import {QuickstartDialog} from './quickstart-dialog'
import {ThemeToggle} from './landing/theme-toggle'
import {SoundToggle} from './landing/sound-toggle'
import {GitHubStarLink} from './landing/github-star-link'

const changelogUrl = `${repoUrl}/releases`

const docs = linkOptions({to: '/docs/$', params: {_splat: ''}, activeOptions: {exact: true}})

const sections = [
  {text: 'Plugins', link: linkOptions({to: '/docs/$', params: {_splat: 'plugins'}})},
  {text: 'Comparison', link: linkOptions({to: '/docs/$', params: {_splat: 'comparison'}})},
]

const more = [
  {text: 'llms.txt', url: '/llms.txt'},
  {text: 'llms-full.txt', url: '/llms-full.txt'},
]

function isInSection(splat: string) {
  const currentSection = splat.split('/')[0]
  return sections.some((section) => section.link.params._splat === currentSection)
}

export function readDocsMenuLinks(splat: string): LinkItemType[] {
  return [
    {type: 'custom', on: 'menu', children: <QuickstartDialog className="mt-2 w-full" />},
    {text: 'Docs', url: '/docs', active: isInSection(splat) ? 'none' : 'nested-url', on: 'menu'},
    ...sections.map((section): LinkItemType => ({
      text: section.text,
      url: `/docs/${section.link.params._splat}`,
      active: 'nested-url',
      on: 'menu',
    })),
    {text: 'Changelog', url: changelogUrl, external: true, on: 'menu'},
    {type: 'menu', on: 'menu', text: 'More', items: more.map((item) => ({...item, external: true}))},
  ]
}

const linkClass =
  'relative inline-flex h-14 items-center text-sm whitespace-nowrap text-fd-muted-foreground transition-colors hover:text-fd-foreground data-[status=active]:text-fd-primary data-[status=active]:after:absolute data-[status=active]:after:inset-x-0 data-[status=active]:after:bottom-0 data-[status=active]:after:h-0.5 data-[status=active]:after:bg-fd-primary'

function MoreMenu() {
  return (
    <Popover>
      <PopoverTrigger className="group inline-flex h-14 items-center gap-1 text-sm text-fd-muted-foreground transition-colors hover:text-fd-foreground data-[state=open]:text-fd-foreground">
        More
        <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
      </PopoverTrigger>
      <PopoverContent align="start" className="flex min-w-44 flex-col p-1">
        {more.map((item) => (
          <a
            key={item.url}
            href={item.url}
            target="_blank"
            rel="noreferrer noopener"
            className="rounded-md px-2.5 py-2 text-sm text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
          >
            {item.text}
          </a>
        ))}
      </PopoverContent>
    </Popover>
  )
}

export function DocsHeaderNav() {
  const {_splat = ''} = useParams({strict: false})
  const inSection = isInSection(_splat)
  return (
    <nav aria-label="Docs sections" className="flex items-center gap-6 ps-8 max-lg:hidden">
      <Link {...docs} data-status={inSection ? undefined : 'active'} className={linkClass}>
        Docs
      </Link>
      {sections.map((section) => (
        <Link key={section.text} {...section.link} className={linkClass}>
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
