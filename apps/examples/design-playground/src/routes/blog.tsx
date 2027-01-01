import type {ComponentProps} from 'react'
import {createFileRoute} from '@tanstack/react-router'

import {Badge} from '@/components/ui/badge'

export const Route = createFileRoute('/blog')({component: Blog})

const POSTS = [
  {image: '/blog/brand-redesign.png', date: 'February 22, 2026', title: 'Our latest brand redesign'},
  {image: '/blog/recognized.png', date: 'February 22, 2026', title: 'Recognized for design'},
  {image: '/blog/campaign.png', date: 'February 22, 2026', title: 'A campaign that connects'},
]

function Post({image, date, title, ...rest}: (typeof POSTS)[number] & ComponentProps<'article'>) {
  return (
    <article {...rest} className="flex w-full flex-col items-start justify-start gap-5 md:flex-1">
      <div className="aspect-[343/255] w-full overflow-hidden md:aspect-[368/420]">
        <img src={image} alt="" className="size-full object-cover" />
      </div>
      <div className="flex w-full flex-col items-start justify-start gap-2">
        <p className="text-base text-muted-foreground">{date}</p>
        <h2 className="text-2xl font-semibold tracking-[-1px] text-foreground">{title}</h2>
      </div>
    </article>
  )
}

function Blog() {
  return (
    <main className="flex w-full flex-col items-start justify-start bg-background md:items-center">
      <section className="flex w-full flex-col items-start justify-start gap-8 px-4 py-8 md:items-center md:gap-16 md:p-20">
        <div className="flex w-full flex-col items-start justify-end gap-4 md:flex-row md:items-end md:justify-start md:gap-6 md:px-16">
          <div className="flex w-full flex-col items-start justify-center gap-4 md:w-auto md:flex-1">
            <div className="flex w-full items-center justify-start">
              <Badge variant="outline" className="bg-background px-3 py-1 text-sm font-normal">
                Resources
              </Badge>
            </div>
            <p className="text-3xl font-semibold tracking-[-1px] text-foreground md:text-5xl">Recent news</p>
          </div>
          <p className="w-full text-base text-muted-foreground md:flex-1">
            Explore the latest trends, bold projects, and creative insights from our agency shaping the future of
            branding, digital experiences, and storytelling.
          </p>
        </div>
        <div className="flex w-full flex-col items-start justify-start gap-6 md:flex-row md:px-16">
          <div className="flex w-full flex-col items-start justify-start gap-6 md:flex-1 md:flex-row">
            {POSTS.map((post) => (
              <Post key={post.title} {...post} />
            ))}
          </div>
        </div>
      </section>
    </main>
  )
}
