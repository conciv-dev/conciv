import {baseOptions} from '@/lib/layout.shared'
import {HomeLayout} from 'fumadocs-ui/layouts/home'
import {GitHubStarLink} from './landing/github-star-link'
import {DefaultNotFound} from 'fumadocs-ui/layouts/home/not-found'

export function NotFound() {
  return (
    <HomeLayout {...baseOptions()} links={[{type: 'custom', children: <GitHubStarLink />}]}>
      <DefaultNotFound />
    </HomeLayout>
  )
}
