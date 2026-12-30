import {Hero} from './hero'
import {SiteNav} from './site-nav'
import {SiteFooter} from './site-footer'
import {HowItWorks} from './how-it-works'
import {BundlerBand} from './bundler-band'
import {SmoothScroll} from './smooth-scroll'
import ClickSpark from '@/components/ClickSpark'
import {FeaturesSection} from './features-section'

export function LandingPage() {
  return (
    <SmoothScroll>
      <div className="od-page min-h-screen">
        <SiteNav />
        <main>
          <ClickSpark sparkColor="var(--od-accent)" sparkRadius={18} sparkCount={6} duration={420}>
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
