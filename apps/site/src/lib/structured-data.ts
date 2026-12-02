import {SITE} from './site-urls'
import {gitConfig} from './shared'
import {FAVICON_SVG_URL} from './brand-assets'

const ORGANIZATION_ID = `${SITE}/#organization`
const WEBSITE_ID = `${SITE}/#website`

function buildOrganizationJsonLd() {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: 'conciv',
    url: SITE,
    logo: `${SITE}${FAVICON_SVG_URL}`,
    sameAs: [`https://github.com/${gitConfig.user}/${gitConfig.repo}`],
  }
}

function buildWebsiteJsonLd() {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: 'conciv',
    url: `${SITE}/`,
    publisher: {'@id': ORGANIZATION_ID},
  }
}

export function buildRootJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [buildWebsiteJsonLd(), buildOrganizationJsonLd()],
  }
}

export type BreadcrumbItem = {
  name: string
  url: string
}

function buildBreadcrumbListJsonLd(items: BreadcrumbItem[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  }
}

type TechArticleInput = {
  title: string
  description: string
  url: string
  image: string
  breadcrumb: BreadcrumbItem[]
}

export function buildDocsPageJsonLd(input: TechArticleInput) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'TechArticle',
        headline: input.title,
        description: input.description,
        url: input.url,
        image: input.image,
        isPartOf: {'@id': WEBSITE_ID},
        publisher: {'@id': ORGANIZATION_ID},
      },
      buildBreadcrumbListJsonLd(input.breadcrumb),
    ],
  }
}
