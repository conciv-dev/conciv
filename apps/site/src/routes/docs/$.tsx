import {createFileRoute, notFound} from '@tanstack/react-router'
import {cn} from '@/lib/utils'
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
      containerProps={{className: mobileHeaderClass}}
      themeSwitch={{component: <DocsHeaderActions />}}
      slots={docsSlots}
      sidebar={{
        collapsible: false,
        className: sidebarClass,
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

const tocListClass = '[&_a:hover]:text-fd-foreground [&_a[data-active=true]:hover]:text-fd-primary'

const emptyTocClass = '[&>#toc-title]:hidden [&>#toc-title+div]:hidden [&>div:last-child]:border-t-0'

const sidebarClass = [
  'border-e',
  'max-md:inset-s-0',
  'max-md:inset-e-auto',
  'max-md:top-(--fd-docs-row-2)',
  'max-md:w-3/5',
  'max-md:min-w-64',
  'max-md:max-w-80',
  'max-md:border-s-0',
  'max-md:shadow-none',
  'max-md:pb-[max(--spacing(4),env(safe-area-inset-bottom))]',
  'max-md:[--fd-sidebar-drawer-offset:-100%]',
  '[&_:is(a[data-active],button[aria-expanded]:not([data-variant]))]:py-1.5',
  '[&_:is(a[data-active],button[aria-expanded]:not([data-variant]))]:bg-transparent',
  '[&_:is(a[data-active=false],button[aria-expanded]:not([data-variant])):hover]:text-fd-foreground',
  '[&_a[data-active=true]]:font-medium',
  '[&_a[data-active=true]]:text-fd-primary',
  '[&_a[data-active]:has([data-docs-icon])]:gap-2.5',
  '[&_a[data-active]:has([data-docs-icon])]:py-1',
  'max-md:[&_:is(a[data-active],button[aria-expanded]:not([data-variant]))]:py-0.75',
  'max-md:[&_a[data-active]:has([data-docs-icon])]:py-0.75',
].join(' ')

const mobileHeaderClass = [
  'max-md:[&_[data-header-body]>div:last-child>a]:inline-flex',
  'max-md:[&_[data-header-body]>div:last-child>a]:order-1',
  'max-md:[&_[data-header-body]>div:last-child>div:last-child]:flex',
  'max-md:[&_[data-header-body]>div:last-child>div:last-child]:order-2',
  'max-md:[&>div:has(+#nd-sidebar-mobile)]:bg-fd-background/60',
  'max-md:[&>div:has(+#nd-sidebar-mobile)]:backdrop-blur-none',
].join(' ')
