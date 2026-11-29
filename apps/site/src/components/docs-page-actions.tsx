import {FileText, MessagesSquare, SquarePen} from 'lucide-react'
import {MarkdownCopyButton, ViewOptionsPopover} from 'fumadocs-ui/layouts/notebook/page'
import {SITE} from '@/lib/site-urls'
import {cn} from '@/lib/utils'

const rowClass =
  'inline-flex items-center gap-2.5 py-1.5 text-sm text-fd-muted-foreground transition-colors hover:text-fd-foreground [&_svg]:size-4 [&_svg]:shrink-0'

export function DocsPageActions({
  markdownUrl,
  githubUrl,
  className,
}: {
  markdownUrl: string
  githubUrl: string
  className?: string
}) {
  const prompt = `Read ${SITE}${markdownUrl}, I want to ask questions about it.`
  const links = [
    {label: 'View .md', href: markdownUrl, icon: <FileText />},
    {
      label: 'Open in Claude',
      href: `https://claude.ai/new?${new URLSearchParams({q: prompt})}`,
      icon: <MessagesSquare />,
    },
    {
      label: 'Open in ChatGPT',
      href: `https://chatgpt.com/?${new URLSearchParams({prompt, hints: 'search'})}`,
      icon: <MessagesSquare />,
    },
  ]

  return (
    <div className={cn('flex flex-col border-t pt-4', className)}>
      <a href={githubUrl} target="_blank" rel="noreferrer noopener" className={rowClass}>
        <SquarePen />
        Edit on GitHub
      </a>
      <MarkdownCopyButton
        markdownUrl={markdownUrl}
        className={`${rowClass} h-auto justify-start rounded-none border-0 bg-transparent px-0 font-normal hover:bg-transparent`}
      >
        Copy as Markdown
      </MarkdownCopyButton>
      {links.map((link) => (
        <a key={link.label} href={link.href} target="_blank" rel="noreferrer noopener" className={rowClass}>
          {link.icon}
          {link.label}
        </a>
      ))}
    </div>
  )
}

export function DocsPageActionsRow({markdownUrl, githubUrl}: {markdownUrl: string; githubUrl: string}) {
  return (
    <div className="flex flex-row flex-wrap items-center gap-2 border-b pb-6 xl:hidden">
      <MarkdownCopyButton markdownUrl={markdownUrl} />
      <ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={githubUrl} pageUrl={`${SITE}${markdownUrl}`} />
    </div>
  )
}
