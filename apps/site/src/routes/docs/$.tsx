import {createFileRoute, notFound} from '@tanstack/react-router'
import {cn} from '@/lib/utils'
import {createServerFn} from '@tanstack/react-start'
import {renderServerComponent} from '@tanstack/react-start/rsc'
import {DocsBody, DocsDescription, DocsPage, DocsTitle} from 'fumadocs-ui/layouts/notebook/page'
import {source} from '@/lib/source'
import {slugsToMarkdownPath} from '@/lib/docs-paths'
import {gitConfig} from '@/lib/shared'
import {DocsShell} from '@/components/docs-shell'
import {DocsPageActions, DocsPageActionsRow} from '@/components/docs-page-actions'
import {buildDocsHead} from '@/lib/docs-head'
import {useMDXComponents} from '@/components/mdx'

type DocsSourcePage = NonNullable<ReturnType<typeof source.getPage>>

export const Route = createFileRoute('/docs/$')({
  component: Page,
  loader: ({params}) => getDocsPage({data: params._splat?.split('/') ?? []}),
  head: ({loaderData, params}) => buildDocsHead({splat: params._splat, page: loaderData}),
})

const getDocsPage = createServerFn({method: 'GET'})
  .validator((slugs: string[]) => slugs)
  .handler(async ({data: slugs}) => {
    const page = source.getPage(slugs)
    if (!page) throw notFound()
    const Renderable = await renderServerComponent(<DocsServerPage page={page} />)
    return {Renderable, title: page.data.title, description: page.data.description}
  })

function DocsServerPage({page}: {page: DocsSourcePage}) {
  const markdownUrl = slugsToMarkdownPath(page.slugs).url
  const githubUrl = `https://github.com/${gitConfig.user}/${gitConfig.repo}/blob/${gitConfig.branch}/apps/site/content/docs/${page.path}`
  const {toc, body: MDX} = page.data

  return (
    <DocsShell tree={source.getPageTree()}>
      <DocsPage
        toc={toc}
        className="*:max-w-175 md:max-xl:pe-20 xl:pt-8"
        tableOfContent={{
          single: true,
          footer: <DocsPageActions markdownUrl={markdownUrl} githubUrl={githubUrl} />,
          container: {className: cn('pt-8', toc.length === 0 && emptyTocClass)},
          list: {className: tocListClass},
        }}
        tableOfContentPopover={{
          list: {className: tocListClass},
          content: {className: 'pb-[max(--spacing(2),env(safe-area-inset-bottom))]'},
        }}
      >
        <DocsTitle className="od-display text-5xl leading-tight font-extrabold max-sm:text-4xl">
          {page.data.title}
        </DocsTitle>
        <DocsDescription className="mb-2 text-xl max-sm:mb-4 max-sm:text-lg">{page.data.description}</DocsDescription>
        <DocsPageActionsRow markdownUrl={markdownUrl} githubUrl={githubUrl} />
        <DocsBody>
          <MDX components={useMDXComponents()} />
        </DocsBody>
      </DocsPage>
    </DocsShell>
  )
}

function Page() {
  const {Renderable} = Route.useLoaderData()
  return <>{Renderable}</>
}

const tocListClass = '[&_a:hover]:text-fd-foreground [&_a[data-active=true]:hover]:text-fd-primary'

const emptyTocClass = '[&>#toc-title]:hidden [&>#toc-title+div]:hidden [&>div:last-child]:border-t-0'
