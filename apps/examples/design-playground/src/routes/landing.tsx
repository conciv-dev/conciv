import {createFileRoute} from '@tanstack/react-router'
import {Bento} from './bento'
import {Faq} from './faq'
import {Features} from './features'
import {FooterPage} from './footer'
import {Hero} from './hero'
import {Testimonials} from './testimonials'

export const Route = createFileRoute('/landing')({component: Landing})

function Landing() {
  return (
    <div className="flex w-full flex-col items-center bg-background">
      <Hero as="div" />
      <main className="flex w-full flex-col items-center bg-background">
        <Features as="div" />
        <Bento as="div" />
        <Testimonials as="div" />
        <Faq as="div" />
      </main>
      <FooterPage />
    </div>
  )
}
