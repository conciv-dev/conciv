'use client'

import {ShieldCheck} from 'lucide-react'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {cn} from '@/lib/utils'
import {useTimedSequence} from '@/lib/use-timed-sequence'
import {DemoFrame, DemoPane} from './demo-frame'

type Effect = 'allow' | 'ask' | 'deny' | 'skipped' | 'none' | 'not read'

type Rule = {readonly label: string; readonly effect: Effect; readonly decides?: boolean}

type Case = {
  readonly fields: readonly (readonly [string, string])[]
  readonly rules: readonly Rule[]
  readonly effect: 'allow' | 'ask' | 'deny'
  readonly result: string
}

const CASES: readonly Case[] = [
  {
    fields: [
      ['action', 'page_eval'],
      ['resource', "document.querySelectorAll('button').length"],
      ['config', '{}'],
    ],
    rules: [
      {label: 'build profile, *', effect: 'allow'},
      {label: 'page_eval fallback', effect: 'ask', decides: true},
      {label: 'saved answers', effect: 'none'},
    ],
    effect: 'ask',
    result: 'Allowed once, returned 12',
  },
  {
    fields: [
      ['action', 'page_eval'],
      ['resource', "document.querySelectorAll('button').length"],
      ['config', "{page_eval: 'allow'}"],
    ],
    rules: [
      {label: 'build profile, *', effect: 'allow'},
      {label: 'config, page_eval', effect: 'allow', decides: true},
      {label: 'page_eval fallback', effect: 'skipped'},
    ],
    effect: 'allow',
    result: 'Ran with no card, returned 12',
  },
  {
    fields: [
      ['action', 'server_restart'],
      ['resource', '*'],
      ['config', "{action: 'server_restart', effect: 'deny'}"],
    ],
    rules: [
      {label: 'build profile, *', effect: 'allow'},
      {label: 'config, server_restart', effect: 'deny', decides: true},
      {label: 'saved answers', effect: 'not read'},
    ],
    effect: 'deny',
    result: 'Refused, no card',
  },
]

const STEP_CALL = 1
const STEP_RULES = 2
const STEP_EFFECT = 3
const STEP_RESULT = 4
const STEPS_PER_CASE = 4

const ENTER_AT = 300
const RULES_AT = 1500
const EFFECT_AT = 2800
const RESULT_AT = 3900
const SCENARIO_INTERVAL = 6000
const TAIL_HOLD = 1800

const AT = CASES.flatMap((_, index) =>
  [0, RULES_AT, EFFECT_AT, RESULT_AT].map((offset) => ENTER_AT + index * SCENARIO_INTERVAL + offset),
)

const TOTAL = ENTER_AT + CASES.length * SCENARIO_INTERVAL + TAIL_HOLD

const HEADLINES = ['idle', 'a tool call arrives', 'rules, in order', 'the last match decides', 'answered']

const EFFECT_BADGE: Record<Effect, {variant: 'outline' | 'destructive'; className?: string}> = {
  allow: {variant: 'outline', className: 'border-(--od-pass)/40 text-(--od-pass)'},
  ask: {variant: 'outline', className: 'border-transparent bg-accent text-accent-foreground'},
  deny: {variant: 'destructive'},
  skipped: {variant: 'outline', className: 'text-muted-foreground'},
  none: {variant: 'outline', className: 'text-muted-foreground'},
  'not read': {variant: 'outline', className: 'text-muted-foreground'},
}

const ROW = 'flex min-h-5 min-w-0 items-center gap-2'

function readStep(fired: number) {
  if (fired === 0) return {index: 0, step: 0}
  return {index: Math.floor((fired - 1) / STEPS_PER_CASE), step: ((fired - 1) % STEPS_PER_CASE) + 1}
}

function CallPane({current, step}: {current: Case; step: number}) {
  const called = step >= STEP_CALL
  const answered = step >= STEP_RESULT
  return (
    <DemoPane label="Tool call" aside="build profile" shown={called}>
      <dl className="flex flex-col gap-1 text-sm">
        {current.fields.map(([name, value], order) => (
          <div
            key={name}
            className={cn(
              ROW,
              'transition-all duration-500',
              called ? 'translate-x-0 opacity-100' : '-translate-x-1 opacity-0',
            )}
            style={{transitionDelay: `${order * 160}ms`}}
          >
            <dt className="w-16 shrink-0 text-muted-foreground">{name}</dt>
            <dd className="truncate font-mono text-[12.5px] text-foreground">{value}</dd>
          </div>
        ))}
        <div
          className={cn(
            ROW,
            'transition-all duration-400',
            answered ? 'translate-x-0 opacity-100' : 'translate-x-2 opacity-0',
          )}
        >
          <dt className="w-16 shrink-0 text-primary">effect</dt>
          <dd className="truncate text-foreground">
            <Badge {...EFFECT_BADGE[current.effect]}>{current.effect}</Badge>
            <span className="ms-2">{current.result}</span>
          </dd>
        </div>
      </dl>
    </DemoPane>
  )
}

function RulesPane({current, step}: {current: Case; step: number}) {
  const listed = step >= STEP_RULES
  const decided = step >= STEP_EFFECT
  const answered = step >= STEP_RESULT
  return (
    <DemoPane label="The rules" aside="last match wins" shown={listed}>
      <ol className="flex flex-col gap-1 text-sm">
        {current.rules.map((rule) => (
          <li
            key={rule.label}
            className={cn(ROW, 'justify-between transition-opacity duration-300', listed ? 'opacity-100' : 'opacity-0')}
          >
            <span
              className={cn(
                'truncate transition-colors duration-300',
                decided && rule.decides === true ? 'text-primary' : 'text-foreground',
              )}
            >
              {rule.label}
            </span>
            <Badge
              {...EFFECT_BADGE[rule.effect]}
              className={cn(
                EFFECT_BADGE[rule.effect].className,
                'transition-opacity duration-300',
                decided ? 'opacity-100' : 'opacity-0',
              )}
            >
              {rule.effect}
            </Badge>
          </li>
        ))}
      </ol>
      <div
        aria-hidden="true"
        className={cn(
          'mt-1 flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 transition-opacity duration-500',
          current.effect === 'ask' && decided ? 'opacity-100' : 'opacity-0',
        )}
      >
        <span className="truncate text-sm">Run JavaScript in the page</span>
        <span className="flex shrink-0 gap-1.5">
          <Button variant="outline" size="xs" tabIndex={-1}>
            Deny
          </Button>
          <Button
            variant={answered ? 'default' : 'outline'}
            size="xs"
            tabIndex={-1}
            className="transition-colors duration-300"
          >
            Allow once
          </Button>
        </span>
      </div>
    </DemoPane>
  )
}

export function PermissionCheckDemo() {
  const {observe, sequence} = useTimedSequence({at: AT, total: TOTAL})
  const {index, step} = readStep(sequence.fired)
  const current = CASES[index]
  if (current === undefined) return null
  return (
    <DemoFrame
      title="Permission check"
      icon={ShieldCheck}
      status={HEADLINES[step] ?? 'idle'}
      done={step >= STEP_RESULT}
      sequence={sequence}
      observe={observe}
      counter={{current: index + 1, total: CASES.length}}
      stages={['call', 'rules', 'effect', 'result']}
      stage={step}
      caption="One check before every tool call"
    >
      <div className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2">
        <CallPane current={current} step={step} />
        <RulesPane current={current} step={step} />
      </div>
    </DemoFrame>
  )
}
