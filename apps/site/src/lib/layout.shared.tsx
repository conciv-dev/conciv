import type {BaseLayoutProps, LinkItemType} from 'fumadocs-ui/layouts/shared'
import {ConcivLockup} from '@internal/brand-react'
import {BookOpenText, Ellipsis, FileStack, FileText, History, Puzzle, Scale} from 'lucide-react'
import {GithubMark, GitHubStarLink} from '@/components/landing/github-star-link'
import {SoundToggle} from '@/components/landing/sound-toggle'
import {QuickstartDialog} from '@/components/quickstart-dialog'
import {repoUrl} from '@/lib/shared'

const themeSwitchClass = [
  'not-dark:[&>svg:first-child]:bg-fd-accent',
  'not-dark:[&>svg:first-child]:text-fd-accent-foreground',
  'dark:[&>svg:last-child]:bg-fd-accent',
  'dark:[&>svg:last-child]:text-fd-accent-foreground',
].join(' ')

const sections = [
  {text: 'Plugins', slug: 'plugins', icon: <Puzzle />},
  {text: 'Comparison', slug: 'comparison', icon: <Scale />},
]

export function readDocsSection(splat: string) {
  return sections.find((section) => section.slug === splat.split('/')[0])?.slug
}

export function baseOptions(section?: string): BaseLayoutProps {
  return {
    nav: {
      title: <ConcivLockup interactive className="h-6 w-auto" />,
    },
    themeSwitch: {className: themeSwitchClass},
    links: [
      {text: 'Docs', url: '/docs', icon: <BookOpenText />, active: section === undefined ? 'nested-url' : 'none'},
      ...sections.map((item): LinkItemType => ({
        text: item.text,
        url: `/docs/${item.slug}`,
        icon: item.icon,
        active: 'nested-url',
      })),
      {text: 'Changelog', url: `${repoUrl}/releases`, icon: <History />, external: true},
      {
        type: 'menu',
        text: 'More',
        icon: <Ellipsis />,
        items: [
          {text: 'llms.txt', url: '/llms.txt', icon: <FileText />, external: true},
          {text: 'llms-full.txt', url: '/llms-full.txt', icon: <FileStack />, external: true},
        ],
      },
      {
        type: 'custom',
        on: 'nav',
        secondary: true,
        children: <GitHubStarLink compact className="text-fd-muted-foreground hover:text-fd-foreground" />,
      },
      {
        type: 'icon',
        on: 'menu',
        label: 'conciv on GitHub',
        text: 'GitHub',
        url: repoUrl,
        icon: <GithubMark />,
        external: true,
      },
      {
        type: 'custom',
        on: 'nav',
        secondary: true,
        children: <SoundToggle className="text-fd-muted-foreground hover:text-fd-foreground" />,
      },
      {type: 'custom', on: 'nav', secondary: true, children: <QuickstartDialog />},
    ],
  }
}
