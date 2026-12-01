import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {z} from 'zod'

const SITE_KEY = /^(?=.{3,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/

const DEFAULT_ROSTER = fileURLToPath(new URL('../spikes/_roster/sites-v1.json', import.meta.url))

const DENIED_DOMAINS = [
  'paypal.com',
  'stripe.com',
  'squareup.com',
  'adyen.com',
  'braintreepayments.com',
  'klarna.com',
  'venmo.com',
  'cash.app',
  'payoneer.com',
  'worldpay.com',
  'checkout.com',
  'wise.com',
  'plaid.com',
  'chase.com',
  'bankofamerica.com',
  'wellsfargo.com',
  'citi.com',
  'capitalone.com',
  'hsbc.com',
  'barclays.com',
  'revolut.com',
  'monzo.com',
  'nhs.uk',
  'mayoclinic.org',
  'webmd.com',
  'login.gov',
  'id.me',
]

const DENIED_LABELS = ['gov', 'gouv', 'gob', 'mil', 'bank']

const DENIED_FRAGMENTS = ['bank', 'health', 'clinic', 'hospital', 'pharma', 'paypal', 'payment', 'stripe']

const SiteSchema = z.strictObject({
  siteKey: z.string().regex(SITE_KEY),
  url: z.url(),
  category: z.enum(['news', 'saas', 'commerce', 'reference', 'other']),
  kind: z.enum(['static', 'spa']),
  needsLogin: z.boolean(),
  robotsCheckedAt: z.iso.datetime({offset: true}).nullable(),
  robotsAllowsPath: z.boolean().nullable(),
  usedBy: z.array(z.enum(['S-01', 'S-02', 'S-03'])).min(1),
})

const RosterSchema = z.strictObject({
  v: z.literal(1),
  generatedAt: z.iso.datetime({offset: true}),
  sites: z.array(SiteSchema),
})

type Site = z.infer<typeof SiteSchema>
type Verdict = 'PASS' | 'FAIL' | 'UNDECIDED'
type Predicate = {id: string; verdict: Verdict; detail: string}
type Report = {verdict: Verdict; predicates: Predicate[]; needsLogin: string[]}

function pass(id: string, detail: string): Predicate {
  return {id, verdict: 'PASS', detail}
}

function fail(id: string, detail: string): Predicate {
  return {id, verdict: 'FAIL', detail}
}

function undecided(id: string, detail: string): Predicate {
  return {id, verdict: 'UNDECIDED', detail}
}

function judge(id: string, ok: boolean, detail: string): Predicate {
  return ok ? pass(id, detail) : fail(id, detail)
}

function countBy(sites: readonly Site[], read: (site: Site) => string): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const site of sites) counts[read(site)] = (counts[read(site)] ?? 0) + 1
  return counts
}

function sameCounts(actual: Record<string, number>, expected: Record<string, number>): boolean {
  const keys = new Set([...Object.keys(actual), ...Object.keys(expected)])
  return [...keys].every((key) => (actual[key] ?? 0) === (expected[key] ?? 0))
}

function describeCounts(counts: Record<string, number>): string {
  return Object.entries(counts)
    .toSorted(([left], [right]) => left.localeCompare(right))
    .map(([key, count]) => `${key}=${count}`)
    .join(' ')
}

function checkMix(
  id: string,
  sites: readonly Site[],
  expected: Record<string, number>,
  read: (site: Site) => string,
): Predicate {
  const counts = countBy(sites, read)
  const total = Object.values(expected).reduce((sum, count) => sum + count, 0)
  const ok = sites.length === total && sameCounts(counts, expected)
  return judge(
    id,
    ok,
    `${sites.length} sites (${describeCounts(counts)}), wanted ${total} (${describeCounts(expected)})`,
  )
}

function checkRobots(sites: readonly Site[]): Predicate {
  const refused = sites.filter((site) => site.robotsAllowsPath === false)
  if (refused.length > 0)
    return fail('Q4', `robots refuses automation on ${refused.map((site) => site.siteKey).join(', ')}`)
  const unchecked = sites.filter((site) => site.robotsAllowsPath === null)
  if (unchecked.length > 0)
    return undecided('Q4', `UNDECIDED: H-19 (${unchecked.length} of ${sites.length} sites have no robots check)`)
  return pass('Q4', `all ${sites.length} sites allow automation on the roster path`)
}

function readHostname(site: Site): string {
  return new URL(site.url).hostname
}

function isDenied(site: Site): boolean {
  const labels = readHostname(site).split('.')
  const registrable = site.siteKey
  if (DENIED_DOMAINS.some((domain) => registrable === domain || registrable.endsWith(`.${domain}`))) return true
  if (labels.some((label) => DENIED_LABELS.includes(label))) return true
  return DENIED_FRAGMENTS.some((fragment) => registrable.includes(fragment))
}

function checkDenylist(sites: readonly Site[]): Predicate {
  const hits = sites.filter(isDenied).map((site) => site.siteKey)
  return judge(
    'Q5',
    hits.length === 0,
    `${hits.length} denylisted hosts${hits.length > 0 ? `: ${hits.join(', ')}` : ''}`,
  )
}

function checkLogins(sites: readonly Site[]): Predicate {
  const login = sites.filter((site) => site.needsLogin)
  const misplaced = login.filter((site) => site.usedBy.some((use) => use !== 'S-01'))
  const names = login.map((site) => site.siteKey).join(', ')
  if (misplaced.length > 0) {
    return fail('Q6', `needsLogin sites outside S-01: ${misplaced.map((site) => site.siteKey).join(', ')}`)
  }
  return pass(
    'Q6',
    `${login.length} needsLogin sites, all S-01 only, listed as human asks${login.length > 0 ? `: ${names}` : ''}`,
  )
}

function checkUnique(sites: readonly Site[]): Predicate {
  const counts = countBy(sites, (site) => site.siteKey)
  const repeated = Object.entries(counts)
    .filter(([, count]) => count > 1)
    .map(([key]) => key)
  return judge(
    'X2',
    repeated.length === 0,
    `${repeated.length} repeated siteKeys${repeated.length > 0 ? `: ${repeated.join(', ')}` : ''}`,
  )
}

function isHostedAt(site: Site): boolean {
  const url = new URL(site.url)
  return url.protocol === 'https:' && (url.hostname === site.siteKey || url.hostname.endsWith(`.${site.siteKey}`))
}

function checkHosts(sites: readonly Site[]): Predicate {
  const stray = sites.filter((site) => !isHostedAt(site)).map((site) => site.siteKey)
  return judge(
    'X3',
    stray.length === 0,
    `${stray.length} urls not https under their siteKey${stray.length > 0 ? `: ${stray.join(', ')}` : ''}`,
  )
}

function checkRobotsPairs(sites: readonly Site[]): Predicate {
  const torn = sites.filter((site) => (site.robotsAllowsPath === null) !== (site.robotsCheckedAt === null))
  return judge('X4', torn.length === 0, `${torn.length} sites with a robots verdict but no check time, or the reverse`)
}

function rollUp(predicates: readonly Predicate[]): Verdict {
  if (predicates.some((predicate) => predicate.verdict === 'FAIL')) return 'FAIL'
  if (predicates.some((predicate) => predicate.verdict === 'UNDECIDED')) return 'UNDECIDED'
  return 'PASS'
}

function withUse(sites: readonly Site[], use: Site['usedBy'][number]): Site[] {
  return sites.filter((site) => site.usedBy.includes(use))
}

function checkSites(sites: readonly Site[]): Report {
  const body = [
    checkMix('Q1', withUse(sites, 'S-01'), {news: 4, saas: 4, commerce: 4}, (site) => site.category),
    checkMix('Q2', withUse(sites, 'S-02'), {static: 10, spa: 10}, (site) => site.kind),
    checkMix('Q3', withUse(sites, 'S-03'), {sites: 20}, () => 'sites'),
    checkRobots(sites),
    checkDenylist(sites),
    checkLogins(sites),
    checkUnique(sites),
    checkHosts(sites),
    checkRobotsPairs(sites),
  ]
  const q7 = rollUp(body)
  const summary = q7 === 'PASS' ? 'every other predicate passes' : `rolled up from the other predicates: ${q7}`
  const predicates = [...body, {id: 'Q7', verdict: q7, detail: summary}]
  const needsLogin = sites.filter((site) => site.needsLogin).map((site) => site.siteKey)
  return {verdict: q7, predicates, needsLogin}
}

function checkText(text: string): Report {
  const parsed = RosterSchema.safeParse(readJson(text))
  if (parsed.success) return checkSites(parsed.data.sites)
  const detail = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
  return {
    verdict: 'FAIL',
    predicates: [fail('X1', `roster does not match its schema: ${detail}`), fail('Q7', 'schema failure')],
    needsLogin: [],
  }
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function render(report: Report): string {
  const lines = report.predicates.map((predicate) => `${predicate.id} ${predicate.verdict} ${predicate.detail}`)
  const logins = report.needsLogin.length > 0 ? report.needsLogin.join(', ') : 'none'
  return [...lines, `needsLogin: ${logins}`, `verdict: ${report.verdict}`].join('\n')
}

function readSource(path: string | undefined): string {
  return path === '-' ? readFileSync(0, 'utf8') : readFileSync(path ?? DEFAULT_ROSTER, 'utf8')
}

function exitCodeFor(verdict: Verdict): number {
  if (verdict === 'PASS') return 0
  return verdict === 'FAIL' ? 1 : 2
}

function main(args: readonly string[]): number {
  const json = args.includes('--json')
  const report = checkText(readSource(args.find((arg) => !arg.startsWith('--') || arg === '-')))
  console.log(json ? JSON.stringify(report, null, 2) : render(report))
  return exitCodeFor(report.verdict)
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2))
