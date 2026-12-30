import {cn} from 'cn'
import {SITE} from '@/lib/site-urls'
import {EditOnGitHub, MarkdownCopyButton, ViewOptionsPopover} from 'fumadocs-ui/layouts/notebook/page'

export function DocsPageActions({
  markdownUrl,
  githubUrl,
  className,
}: {
  markdownUrl: string
  githubUrl: string
  className?: string
}) {
  return (
    <div className={cn('flex flex-row flex-wrap items-center gap-2', className)}>
      <MarkdownCopyButton markdownUrl={markdownUrl} />
      <ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={githubUrl} pageUrl={`${SITE}${markdownUrl}`} />
      <EditOnGitHub href={githubUrl} />
    </div>
  )
}
