import {createFileRoute} from '@tanstack/react-router'
import {Card} from '@/components/ui/card'
import {Logo51, Logo55, Logo8, LogoSpiral} from '@/components/logos'
import {Separator} from '@/components/ui/separator'

export const Route = createFileRoute('/contact')({component: Contact})

const CONTROL =
  'w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-card-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50'

const REACH = [
  {label: 'Phone', value: '+323-25-8964'},
  {label: 'Email', value: 'me@shadcnspace.com'},
]

const LOCATION = {label: 'Location', value: 'Mark Avenue, Dalls Road, New York'}

const LOGOS = [Logo55, LogoSpiral, Logo51, Logo8]

function Detail({label, value}: {label: string; value: string}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-base font-medium text-card-foreground">{value}</span>
    </div>
  )
}

function Contact() {
  return (
    <main className="flex w-full flex-col items-center bg-background">
      <section className="flex w-full flex-col items-center gap-8 px-4 py-8 lg:gap-12 lg:p-20">
        <div className="flex w-full flex-col gap-6 lg:flex-row lg:items-center lg:justify-between lg:gap-6 lg:px-16">
          <div className="flex flex-col gap-6 lg:flex-1 lg:gap-12 lg:pr-12">
            <div className="flex flex-col gap-4 lg:gap-6">
              <div className="flex items-center gap-1.5 text-base text-muted-foreground">
                <span aria-hidden="true" className="text-teal-400">
                  &bull;
                </span>
                <span>We can help</span>
              </div>
              <h1 className="text-4xl font-semibold text-card-foreground lg:font-medium">
                Let&rsquo;s discuss about your project and take it the next level.
              </h1>
            </div>
            <div className="flex flex-col gap-4 lg:gap-12">
              <div className="flex flex-col gap-4 lg:flex-row lg:justify-between lg:gap-4">
                {REACH.map((detail) => (
                  <Detail key={detail.label} {...detail} />
                ))}
              </div>
              <Detail {...LOCATION} />
            </div>
            <Separator />
            <div className="flex flex-col gap-4 lg:gap-6">
              <span className="text-base text-muted-foreground">Trusted by</span>
              <div className="grid grid-cols-2 items-center gap-8 text-muted-foreground sm:grid-cols-4">
                {LOGOS.map((Mark, index) => (
                  <Mark key={index} />
                ))}
              </div>
            </div>
          </div>
          <Card className="w-full gap-6 border-border p-6 shadow-none lg:flex-1 lg:gap-8 lg:p-8">
            <h2 className="text-2xl font-semibold text-card-foreground">Start the project</h2>
            <form className="flex flex-col gap-6 lg:gap-8">
              <div className="flex flex-col gap-4 lg:gap-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:gap-4">
                  <input
                    className={CONTROL}
                    type="text"
                    name="first-name"
                    aria-label="First name"
                    placeholder="First name"
                  />
                  <input
                    className={CONTROL}
                    type="text"
                    name="last-name"
                    aria-label="Last name"
                    placeholder="Last name"
                  />
                </div>
                <input
                  className={CONTROL}
                  type="email"
                  name="email"
                  aria-label="Email"
                  placeholder="youremail@website.com"
                />
                <select className={CONTROL} name="country" aria-label="Country" defaultValue="">
                  <option value="" disabled>
                    Country
                  </option>
                  <option value="us">United States</option>
                  <option value="gb">United Kingdom</option>
                  <option value="de">Germany</option>
                </select>
                <textarea
                  className={CONTROL}
                  name="message"
                  rows={3}
                  aria-label="Let us know about your project"
                  placeholder="Let us know about your project"
                />
                <label className="flex items-start gap-3 text-sm text-card-foreground">
                  <input type="checkbox" name="terms" className="rounded-sm border-border" />
                  I have read and acknowledge the Terms and Conditions
                </label>
              </div>
              <button
                type="submit"
                className="w-full rounded-md bg-blue-500 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                Submit Inquiry
              </button>
            </form>
          </Card>
        </div>
      </section>
    </main>
  )
}
