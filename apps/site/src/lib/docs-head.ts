import {DEFAULT_DESCRIPTION, DEFAULT_TITLE, docsOgImageUrl, docsPageUrl, SITE} from './site-urls'
import {seo} from './seo'
import {buildDocsPageJsonLd, type BreadcrumbItem} from './structured-data'

type DocsHeadInput = {
  splat: string | undefined
  page?: {
    title: string
    description?: string
    breadcrumb: BreadcrumbItem[]
  }
}

export function buildDocsHead({splat, page}: DocsHeadInput) {
  const pageTitle = page?.title ?? DEFAULT_TITLE
  const description = page?.description ?? DEFAULT_DESCRIPTION
  const title = page ? `${pageTitle} | conciv` : DEFAULT_TITLE
  const ogImage = docsOgImageUrl(splat)
  const url = docsPageUrl(splat)
  const docsRoot = {name: 'Docs', url: docsPageUrl(undefined)}
  const trail = (page?.breadcrumb ?? []).map((item) => ({name: item.name, url: `${SITE}${item.url}`}))
  const breadcrumb = [docsRoot, ...trail.filter((item) => item.url !== docsRoot.url)]

  return {
    meta: seo({title, description, image: ogImage}),
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify(buildDocsPageJsonLd({title: pageTitle, description, url, image: ogImage, breadcrumb})),
      },
    ],
  }
}
