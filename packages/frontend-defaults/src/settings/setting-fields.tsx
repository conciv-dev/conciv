import {For, splitProps, type JSX} from 'solid-js'
import ChevronDown from 'lucide-solid/icons/chevron-down'
import {
  RadioGroupPrimitive as RadioGroup,
  SegmentGroup,
  Select,
  Switch,
  createListCollection,
  skinDefinition,
  type SchemePair,
  type SkinName,
} from '@conciv/ui-kit-system'
import {useFieldContext} from './form-context.js'
import {MICRO, SettingRow} from './settings-ui.js'

type Option = {value: string; label: string}

type FieldProps = {label: string; hint?: string; lock?: string}

const SEGMENT_ROOT = '!grid w-full !gap-0.5 !p-0.5 !bg-chat-sunken !border-chat-line-soft !rounded-chat-sm'
const SEGMENT_ITEM = '!text-chat-sm !leading-inherit !rounded-chat-chip'
const SEGMENT_INDICATOR = '!rounded-chat-chip !bg-chat-fill-strong !border-chat-line-2 !shadow-none'

export function SegmentField(props: FieldProps & {options: readonly Option[]}): JSX.Element {
  const [local] = splitProps(props, ['label', 'hint', 'lock', 'options'])
  const field = useFieldContext<string>()
  return (
    <SettingRow label={local.label} hint={local.hint} lock={local.lock} layout="stack">
      <SegmentGroup.Root
        class={SEGMENT_ROOT}
        aria-label={local.label}
        style={{'grid-template-columns': `repeat(${local.options.length}, minmax(0, 1fr))`}}
        name={field().name}
        value={field().state.value}
        readOnly={Boolean(local.lock)}
        onValueChange={(details) => {
          if (details.value) field().handleChange(details.value)
        }}
      >
        <SegmentGroup.Indicator class={SEGMENT_INDICATOR} />
        <For each={local.options}>
          {(option) => (
            <SegmentGroup.Item class={SEGMENT_ITEM} value={option.value}>
              <SegmentGroup.ItemText>{option.label}</SegmentGroup.ItemText>
              <SegmentGroup.ItemControl />
              <SegmentGroup.ItemHiddenInput />
            </SegmentGroup.Item>
          )}
        </For>
      </SegmentGroup.Root>
    </SettingRow>
  )
}

const SKINS = 'grid grid-cols-2 gap-2'
const SKIN =
  'flex flex-col overflow-hidden rounded-chat-sm border border-chat-line cursor-pointer trans-border data-checked:border-chat-accent data-checked:shadow-chat-ring-accent data-focus-visible:outline-focus data-focus-visible:outline-offset-2 data-readonly:cursor-default'
const SKIN_PREVIEW = 'flex flex-col gap-1.25 h-14.5 p-2'
const SKIN_BAR = 'h-1.25'
const SKIN_CAPTION =
  'flex items-center justify-between py-1.75 px-2.25 border-bs border-chat-line-soft text-chat-sm leading-inherit text-chat-text-hi'
const SKIN_TAG: Record<SkinName, string> = {conciv: 'default', terminal: 'mono'}

function schemeColor(pair: SchemePair): string {
  return `light-dark(${pair.light}, ${pair.dark})`
}

function SkinPreview(props: {name: SkinName}): JSX.Element {
  const skin = () => skinDefinition(props.name)
  const radius = () => skin().scalars['chat-radius-chip']
  return (
    <div class={SKIN_PREVIEW} style={{background: schemeColor(skin().pairs['chat-panel'])}} aria-hidden="true">
      <div
        class={SKIN_BAR}
        style={{width: '60%', background: schemeColor(skin().pairs['chat-line-2']), 'border-radius': radius()}}
      />
      <div
        class={SKIN_BAR}
        style={{width: '85%', background: schemeColor(skin().pairs['chat-line']), 'border-radius': radius()}}
      />
      <div
        class={`${SKIN_BAR} mt-auto w-6`}
        style={{background: schemeColor(skin().pairs['chat-accent']), 'border-radius': radius()}}
      />
    </div>
  )
}

export function SkinField(props: FieldProps & {skins: readonly SkinName[]; shown?: SkinName}): JSX.Element {
  const [local] = splitProps(props, ['label', 'hint', 'lock', 'skins', 'shown'])
  const field = useFieldContext<SkinName>()
  return (
    <SettingRow label={local.label} hint={local.hint} lock={local.lock} layout="stack">
      <RadioGroup.Root
        class={SKINS}
        aria-label={local.label}
        name={field().name}
        value={local.shown ?? field().state.value}
        readOnly={Boolean(local.lock)}
        onValueChange={(details) => {
          const next = local.skins.find((name) => name === details.value)
          if (next) field().handleChange(next)
        }}
      >
        <For each={local.skins}>
          {(name) => (
            <RadioGroup.Item class={SKIN} value={name}>
              <SkinPreview name={name} />
              <span class={SKIN_CAPTION}>
                <RadioGroup.ItemText class="block text-cap-box">{skinDefinition(name).label}</RadioGroup.ItemText>
                <span class={MICRO}>{SKIN_TAG[name]}</span>
              </span>
              <RadioGroup.ItemControl class="hidden" />
              <RadioGroup.ItemHiddenInput />
            </RadioGroup.Item>
          )}
        </For>
      </RadioGroup.Root>
    </SettingRow>
  )
}

const SELECT_TRIGGER = '!w-37.5'

type Choice<Value extends string> = {value: Value; label: string}

type SelectInputProps<Value extends string> = {
  name: string
  options: readonly Choice<Value>[]
  value: Value | undefined
  readOnly: boolean
  onChange: (value: Value) => void
}

export function SelectInput<Value extends string>(props: SelectInputProps<Value>): JSX.Element {
  const collection = () => createListCollection({items: [...props.options]})
  return (
    <Select.Root
      collection={collection()}
      name={props.name}
      value={props.value === undefined ? [] : [props.value]}
      readOnly={props.readOnly}
      onValueChange={(details) => {
        const next = props.options.find((option) => option.value === details.value.at(0))
        if (next) props.onChange(next.value)
      }}
    >
      <Select.Control>
        <Select.Trigger class={SELECT_TRIGGER}>
          <Select.ValueText />
          <Select.Indicator>
            <ChevronDown class="size-3 text-chat-dim" aria-hidden="true" />
          </Select.Indicator>
        </Select.Trigger>
      </Select.Control>
      <Select.Positioner>
        <Select.Content>
          <For each={props.options}>
            {(option) => (
              <Select.Item item={option}>
                <Select.ItemText>{option.label}</Select.ItemText>
              </Select.Item>
            )}
          </For>
        </Select.Content>
      </Select.Positioner>
      <Select.HiddenSelect />
    </Select.Root>
  )
}

export function SelectField(props: FieldProps & {options: readonly Option[]}): JSX.Element {
  const [local] = splitProps(props, ['label', 'hint', 'lock', 'options'])
  const field = useFieldContext<string>()
  return (
    <SettingRow label={local.label} hint={local.hint} lock={local.lock}>
      <SelectInput
        name={field().name}
        options={local.options}
        value={field().state.value}
        readOnly={Boolean(local.lock)}
        onChange={(value) => field().handleChange(value)}
      />
    </SettingRow>
  )
}

type SwitchInputProps = {
  label: string
  name: string
  checked: boolean
  readOnly: boolean
  onChange: (checked: boolean) => void
}

export function SwitchInput(props: SwitchInputProps): JSX.Element {
  return (
    <Switch.Root
      aria-label={props.label}
      name={props.name}
      checked={props.checked}
      readOnly={props.readOnly}
      onCheckedChange={(details) => props.onChange(details.checked)}
    >
      <Switch.Control>
        <Switch.Thumb />
      </Switch.Control>
      <Switch.HiddenInput />
    </Switch.Root>
  )
}

export function SwitchField(props: FieldProps): JSX.Element {
  const [local] = splitProps(props, ['label', 'hint', 'lock'])
  const field = useFieldContext<boolean>()
  return (
    <SettingRow label={local.label} hint={local.hint} lock={local.lock}>
      <SwitchInput
        label={local.label}
        name={field().name}
        checked={field().state.value}
        readOnly={Boolean(local.lock)}
        onChange={(checked) => field().handleChange(checked)}
      />
    </SettingRow>
  )
}
