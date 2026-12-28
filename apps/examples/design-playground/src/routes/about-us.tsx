import {createFileRoute} from '@tanstack/react-router'
import {Plus, VectorSquare, WandSparkles, Zap} from 'lucide-react'

export const Route = createFileRoute('/about-us')({component: AboutUs})

const DISCIPLINES = [
  {label: 'Creativity', Icon: WandSparkles, tint: 'bg-blue-500/10', ink: 'text-blue-500'},
  {label: 'Innovation', Icon: Zap, tint: 'bg-teal-400/10', ink: 'text-teal-400'},
  {label: 'Strategy', Icon: VectorSquare, tint: 'bg-orange-400/10', ink: 'text-orange-400'},
]

const STATS = [
  {value: '40', label: 'Total Projects Completed'},
  {value: '15', label: 'Years of Experience'},
  {value: '12', label: 'Design Awards'},
]

function Stat({value, label}: (typeof STATS)[number]) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-10">
      <div className="flex flex-col items-center justify-center gap-3 px-1">
        <div className="flex items-start gap-2">
          <div className="flex items-center pt-2">
            <Plus className="size-12 text-foreground" strokeWidth={3.6} />
          </div>
          <span className="text-9xl font-medium tracking-[-1.5px] text-foreground">{value}</span>
        </div>
        <div className="flex items-center justify-center gap-2">
          <span className="text-base leading-6 text-muted-foreground">{label}</span>
        </div>
      </div>
    </div>
  )
}

function AboutUs() {
  return (
    <main className="flex w-full flex-col items-center bg-background">
      <section className="flex w-full flex-col items-center gap-16 px-20 py-24">
        <div className="flex w-full flex-col items-center justify-center px-16">
          <div className="flex w-full flex-col gap-4">
            <h1 className="w-full text-center text-5xl font-medium tracking-[-1px] text-foreground">
              Crafting exceptional, well experienced &amp; technology driven strategies to drive impactful results with
            </h1>
            <div className="flex w-full flex-col items-center justify-center gap-4">
              <div className="flex items-center gap-2">
                {DISCIPLINES.map(({label, Icon, tint, ink}) => (
                  <div key={label} className={`flex items-center gap-3 rounded-full px-6 py-2 ${tint}`}>
                    <Icon className={`size-10 ${ink}`} />
                    <span
                      className={`font-[family-name:'Instrument_Serif',ui-serif,Georgia,serif] text-4xl leading-9 tracking-[-1px] ${ink}`}
                    >
                      {label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="flex w-full items-start px-16">
          <div className="flex w-full flex-wrap items-center justify-center gap-6">
            {STATS.flatMap((stat, index) => [
              index > 0 ? <div key={`${stat.value}-rule`} className="h-40 w-px bg-border" /> : null,
              <Stat key={stat.value} {...stat} />,
            ])}
          </div>
        </div>
      </section>
    </main>
  )
}
