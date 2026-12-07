import {createFileRoute, notFound} from '@tanstack/react-router'
import {createServerFn} from '@tanstack/react-start'
import {DocsBody, DocsDescription, DocsPage, DocsTitle} from 'fumadocs-ui/layouts/notebook/page'
import {getBreadcrumbItems, type BreadcrumbItem} from 'fumadocs-core/breadcrumb'
import {useFumadocsLoader} from 'fumadocs-core/source/client'
import {Suspense, type ComponentProps} from 'react'
import Link from 'fumadocs-core/link'
import {ConcivLockup} from '@internal/brand-react'
import {cn} from 'cn'
import browserCollections from 'collections/browser'
import {source} from '@/lib/source'
import {slugsToMarkdownPath} from '@/lib/docs-paths'
import {gitConfig} from '@/lib/shared'
import {DocsLayout} from 'fumadocs-ui/layouts/notebook'
import {baseOptions, readDocsSection} from '@/lib/layout.shared'
import {DocsSidebarSeparator} from '@/components/docs-sidebar-separator'
import {ThemeToggle} from '@/components/landing/theme-toggle'
import {SoundToggle} from '@/components/landing/sound-toggle'
import {GitHubStarLink} from '@/components/landing/github-star-link'
import {QuickstartDialog} from '@/components/quickstart-dialog'
import {DocsPageActions} from '@/components/docs-page-actions'
import {buildDocsHead} from '@/lib/docs-head'
import {useMDXComponents} from '@/components/mdx'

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
    const tree = source.getPageTree()

    return {
      path: page.path,
      markdownUrl: slugsToMarkdownPath(page.slugs).url,
      title: page.data.title,
      description: page.data.description,
      breadcrumb: getBreadcrumbItems(page.url, tree, {includePage: page.slugs.length > 0}).flatMap(readCrumb),
      pageTree: await source.serializePageTree(tree),
    }
  })

function readCrumb({name, url}: BreadcrumbItem): {name: string; url: string}[] {
  if (url === undefined) return []
  return [{name: typeof name === 'string' ? name : (url.split('/').findLast(Boolean) ?? url), url}]
}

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
        className="@container *:max-w-175 md:max-xl:pe-20 xl:pt-8"
        tableOfContent={{
          style: 'clerk',
          single: true,
          container: {className: 'pt-8'},
          footer: (
            <DocsPageActions
              markdownUrl={markdownUrl}
              githubUrl={githubUrl}
              className={toc.length === 0 ? undefined : 'border-t pt-4'}
            />
          ),
        }}
        tableOfContentPopover={{style: 'clerk'}}
      >
        <DocsTitle className="od-display text-5xl leading-tight font-extrabold max-sm:text-4xl">
          {frontmatter.title}
        </DocsTitle>
        <DocsDescription className="mb-2 text-xl max-sm:mb-4 max-sm:text-lg">{frontmatter.description}</DocsDescription>
        <DocsPageActions markdownUrl={markdownUrl} githubUrl={githubUrl} className="border-b pb-6 xl:hidden" />
        <DocsBody>
          <MDX components={useMDXComponents()} />
        </DocsBody>
      </DocsPage>
    )
  },
})

function DocsMenuBanner({children}: ComponentProps<'div'>) {
  return (
    <div className="flex flex-col gap-3 p-4 pb-2 md:hidden">
      <div className="flex items-center">
        <Link href="/" aria-label="conciv home">
          <ConcivLockup interactive className="h-6 w-auto" />
        </Link>
        {children}
      </div>
      <QuickstartDialog className="w-full" />
    </div>
  )
}

function DocsMenuFooter({children, className, ...props}: ComponentProps<'div'>) {
  return (
    <div {...props} className={cn(className, 'max-lg:flex')}>
      <GitHubStarLink compact className="me-auto text-fd-muted-foreground hover:text-fd-foreground" />
      {children}
      <SoundToggle className="text-fd-muted-foreground hover:text-fd-foreground" />
    </div>
  )
}

function Page() {
  const {path, pageTree, markdownUrl} = useFumadocsLoader(Route.useLoaderData())
  const {_splat = ''} = Route.useParams()
  const base = baseOptions(readDocsSection(_splat))
  return (
    <DocsLayout
      {...base}
      nav={{...base.nav, mode: 'top'}}
      slots={{themeSwitch: ThemeToggle}}
      sidebar={{
        collapsible: false,
        className: 'md:border-e',
        components: {Separator: DocsSidebarSeparator},
        banner: DocsMenuBanner,
        footer: DocsMenuFooter,
      }}
      tree={pageTree}
    >
      <Suspense>{clientLoader.useContent(path, {markdownUrl, path})}</Suspense>
    </DocsLayout>
  )
}
