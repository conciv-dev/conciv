import {ClickSpark} from '@/components/click-spark'
import {SiteNav} from './site-nav'
import {Hero} from './hero'
import {BundlerBand} from './bundler-band'
import {FeaturesSection} from './features-section'
import {HowItWorks} from './how-it-works'
import {SiteFooter} from './site-footer'
import {SmoothScroll} from './smooth-scroll'

export function LandingPage() {
  return (
    <SmoothScroll>
      <div className="od-page min-h-screen">
        <SiteNav />
        <main>
          <ClickSpark>
            <Hero />
          </ClickSpark>
          <BundlerBand />
          <FeaturesSection />
          <HowItWorks />
        </main>
        <SiteFooter />
      </div>
    </SmoothScroll>
  )
}
