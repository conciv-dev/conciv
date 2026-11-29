import {createFileRoute, notFound} from '@tanstack/react-router'
import {createServerFn} from '@tanstack/react-start'
import {DocsBody, DocsDescription, DocsPage, DocsTitle} from 'fumadocs-ui/layouts/notebook/page'
import {useFumadocsLoader} from 'fumadocs-core/source/client'
import {Suspense} from 'react'
import browserCollections from 'collections/browser'
import {source} from '@/lib/source'
import {slugsToMarkdownPath} from '@/lib/docs-paths'
import {gitConfig} from '@/lib/shared'
import {DocsLayout} from 'fumadocs-ui/layouts/notebook'
import {baseOptions} from '@/lib/layout.shared'
import {DocsSidebarSeparator} from '@/components/docs-sidebar-separator'
import {
  DocsDrawerTrigger,
  DocsHeaderNav,
  docsDrawerLinks,
  DocsHeaderActions,
  docsSlots,
  SidebarBanner,
  SidebarFooter,
} from '@/components/docs-header-nav'
import {DocsPageActions, DocsPageActionsRow} from '@/components/docs-page-actions'
import {buildDocsHead} from '@/lib/docs-head'
import {useMDXComponents} from '@/components/mdx'
import {TOC, TOCPopover, TOCProvider} from '@/components/fumadocs/layouts/notebook/page/slots/toc'

export const Route = createFileRoute('/docs/$')({
  component: Page,
  loader: async ({params}) => {
    const slugs = params._splat?.split('/') ?? []
    const data = await serverLoader({data: slugs})
    await clientLoader.preload(data.path)
    return data
  },
  head: ({loaderData, params}) => buildDocsHead({splat: params._splat, page: loaderData}),
})

const serverLoader = createServerFn({
  method: 'GET',
})
  .validator((slugs: string[]) => slugs)
  .handler(async ({data: slugs}) => {
    const page = source.getPage(slugs)
    if (!page) throw notFound()

    return {
      path: page.path,
      markdownUrl: slugsToMarkdownPath(page.slugs).url,
      title: page.data.title,
      description: page.data.description,
      pageTree: await source.serializePageTree(source.getPageTree()),
    }
  })

const clientLoader = browserCollections.docs.createClientLoader({
  component(
    {toc, frontmatter, default: MDX},
    {
      markdownUrl,
      path,
    }: {
      markdownUrl: string
      path: string
    },
  ) {
    const githubUrl = `https://github.com/${gitConfig.user}/${gitConfig.repo}/blob/${gitConfig.branch}/apps/site/content/docs/${path}`

    return (
      <DocsPage
        toc={toc}
        slots={{toc: {provider: TOCProvider, main: TOC, popover: TOCPopover}}}
        className="*:max-w-175 md:max-xl:pe-20 xl:pt-8"
        tableOfContent={{
          single: true,
          footer: (
            <DocsPageActions
              markdownUrl={markdownUrl}
              githubUrl={githubUrl}
              className={toc.length === 0 ? 'border-t-0' : undefined}
            />
          ),
        }}
      >
        <DocsTitle className="od-display text-5xl leading-tight font-extrabold max-sm:text-4xl">
          {frontmatter.title}
        </DocsTitle>
        <DocsDescription className="mb-2 text-xl max-sm:mb-4 max-sm:text-lg">{frontmatter.description}</DocsDescription>
        <DocsPageActionsRow markdownUrl={markdownUrl} githubUrl={githubUrl} />
        <DocsBody>
          <MDX components={useMDXComponents()} />
        </DocsBody>
      </DocsPage>
    )
  },
})

function Page() {
  const {path, pageTree, markdownUrl} = useFumadocsLoader(Route.useLoaderData())
  const base = baseOptions()
  return (
    <DocsLayout
      {...base}
      nav={{
        ...base.nav,
        mode: 'top',
        children: (
          <>
            <DocsDrawerTrigger />
            <DocsHeaderNav />
          </>
        ),
      }}
      links={docsDrawerLinks()}
      themeSwitch={{component: <DocsHeaderActions />}}
      slots={docsSlots}
      sidebar={{
        collapsible: false,
        banner: SidebarBanner,
        footer: SidebarFooter,
        components: {Separator: DocsSidebarSeparator},
      }}
      tree={pageTree}
    >
      <Suspense>{clientLoader.useContent(path, {markdownUrl, path})}</Suspense>
    </DocsLayout>
  )
}
