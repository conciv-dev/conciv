import {createFileRoute} from '@tanstack/react-router'
import {Badge} from '@/components/ui/badge'

export const Route = createFileRoute('/portfolio')({component: Portfolio})

type Project = {name: string; image: string; crop: string; meta: string; tags: [string, string]}

const PROJECTS: Project[] = [
  {
    name: 'FlowBank',
    image: 'flowbank',
    crop: 'object-top',
    meta: 'gap-3',
    tags: ['UX Research', 'Interface Design'],
  },
  {
    name: 'Academy.co',
    image: 'academy',
    crop: 'object-center',
    meta: 'gap-4',
    tags: ['Product Design', 'Interaction Design'],
  },
  {
    name: 'Genome',
    image: 'genome',
    crop: 'object-center',
    meta: 'gap-4',
    tags: ['Brand identity design', 'UX Research'],
  },
  {
    name: 'Hotto',
    image: 'hotto',
    crop: 'object-top',
    meta: 'gap-4',
    tags: ['Visual Storytelling', 'Web & Mobile Design'],
  },
]

const ROWS: Project[][] = [PROJECTS.slice(0, 2), PROJECTS.slice(2)]

const TAG = 'gap-1.5 bg-background px-3 py-1 text-sm font-normal'
const FRAME = 'relative aspect-[343/262] w-full overflow-clip rounded-[12px] xl:aspect-[564/370]'

function Project({name, image, crop, meta, tags}: Project) {
  return (
    <article className="flex w-full flex-col items-start gap-6 xl:min-w-px xl:flex-1">
      <div className={FRAME}>
        <img src={`/portfolio/${image}.png`} alt="" className={`absolute inset-0 size-full object-cover ${crop}`} />
      </div>
      <div className={`flex w-full flex-col items-start ${meta}`}>
        <p className="text-2xl font-medium tracking-[-1px]">{name}</p>
        <div className="flex items-start gap-3">
          {tags.map((tag) => (
            <Badge key={tag} variant="outline" className={TAG}>
              {tag}
            </Badge>
          ))}
        </div>
      </div>
    </article>
  )
}

function Portfolio() {
  return (
    <main className="flex w-full flex-col items-center overflow-clip bg-background">
      <section className="flex w-full flex-col items-center gap-8 overflow-clip px-4 py-8 xl:gap-12 xl:p-20">
        <div className="flex w-full flex-col items-start gap-4 xl:px-16">
          <div className="flex w-full items-center justify-center">
            <Badge variant="outline" className={TAG}>
              Portfolio
            </Badge>
          </div>
          <div className="flex w-full flex-col items-center justify-center xl:justify-start">
            <h1 className="text-center text-3xl font-semibold tracking-[-1px] xl:text-5xl xl:text-balance">
              How we transformed a small business’s online presence
            </h1>
          </div>
        </div>
        <div className="flex w-full items-start gap-6 xl:px-16">
          <div className="flex min-w-px flex-1 flex-col items-center justify-center gap-6 xl:gap-8">
            {ROWS.map((row) => (
              <div
                key={row[0].name}
                className="flex w-full flex-col items-start justify-center gap-6 xl:flex-row xl:items-center xl:justify-start"
              >
                {row.map((project) => (
                  <Project key={project.name} {...project} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  )
}
