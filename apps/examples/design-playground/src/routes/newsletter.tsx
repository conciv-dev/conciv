import {createFileRoute} from '@tanstack/react-router'
import {Button} from '@/components/ui/button'

export const Route = createFileRoute('/newsletter')({component: Newsletter})

export function Newsletter({as: Tag = 'main'}: {as?: 'main' | 'div'}) {
  return (
    <Tag className="flex w-full flex-col items-center overflow-clip bg-background">
      <section className="flex w-full flex-col items-center gap-8 overflow-clip px-4 py-8 xl:gap-16 xl:px-20 xl:py-24">
        <div className="flex w-full items-start gap-6 xl:px-16">
          <div className="relative flex w-full flex-col items-center justify-center gap-2.5 bg-teal-400/20 px-4 py-16 xl:grow xl:px-0 xl:py-24">
            <img
              src="/newsletter/rays-mobile.svg"
              alt=""
              className="absolute top-1/2 left-0 w-full -translate-y-1/2 xl:hidden"
            />
            <img
              src="/newsletter/rays-desktop.svg"
              alt=""
              className="absolute top-1/2 left-0 hidden w-full -translate-y-1/2 xl:block"
            />
            <div className="relative flex w-full flex-col items-center gap-8 xl:gap-10">
              <div className="flex w-full flex-col items-center gap-5 text-center">
                <p className="w-full text-3xl font-semibold tracking-[-1px] text-card-foreground xl:w-auto xl:text-5xl">
                  Subscribe to Newsletter
                </p>
                <p className="w-full text-base text-muted-foreground xl:w-auto">
                  Join 1,000,000+ subscribers receiving expert tips on earning more, investing <br />
                  smarter and living better, all in our free newsletter.
                </p>
              </div>
              <div className="flex w-full items-center gap-6 rounded-full border bg-background py-2 pr-2 pl-8 xl:w-1/2">
                <p className="min-w-px flex-1 text-sm text-card-foreground xl:text-base">Email address</p>
                <Button className="h-auto rounded-full px-5 py-2.5 xl:px-6 xl:py-3.5">
                  Subscribe
                  <img src="/newsletter/arrow-right.svg" alt="" className="shrink-0" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </Tag>
  )
}
