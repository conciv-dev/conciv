import type {BaseLayoutProps} from 'fumadocs-ui/layouts/shared'
import {ConcivLockup} from '@internal/brand-react'
import {GitHubStarLink} from '@/components/landing/github-star-link'
import {SoundToggle} from '@/components/landing/sound-toggle'
import {QuickstartDialog} from '@/components/quickstart-dialog'
import {repoUrl} from '@/lib/shared'

const themeSwitchClass = [
  'not-dark:[&>svg:first-child]:bg-fd-accent',
  'not-dark:[&>svg:first-child]:text-fd-accent-foreground',
  'dark:[&>svg:last-child]:bg-fd-accent',
  'dark:[&>svg:last-child]:text-fd-accent-foreground',
].join(' ')

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: <ConcivLockup interactive className="h-6 w-auto" />,
    },
    themeSwitch: {className: themeSwitchClass},
    links: [
      {text: 'Docs', url: '/docs', active: 'url'},
      {text: 'Plugins', url: '/docs/plugins', active: 'nested-url'},
      {text: 'Comparison', url: '/docs/comparison', active: 'nested-url'},
      {text: 'Changelog', url: `${repoUrl}/releases`, external: true},
      {
        type: 'menu',
        text: 'More',
        items: [
          {text: 'llms.txt', url: '/llms.txt', external: true},
          {text: 'llms-full.txt', url: '/llms-full.txt', external: true},
        ],
      },
      {
        type: 'custom',
        secondary: true,
        children: <GitHubStarLink compact className="text-fd-muted-foreground hover:text-fd-foreground" />,
      },
      {
        type: 'custom',
        secondary: true,
        children: <SoundToggle className="text-fd-muted-foreground hover:text-fd-foreground" />,
      },
      {type: 'custom', secondary: true, children: <QuickstartDialog className="max-lg:mt-2 max-lg:w-full" />},
    ],
  }
}
