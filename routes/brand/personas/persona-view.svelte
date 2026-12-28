<script lang="ts" module>
  /** The cards of a persona, each edited on its own. */
  export type PersonaSection = 'about' | 'day' | 'reads' | 'mind' | 'timing' | 'start' | 'questions'
</script>

<script lang="ts">
  import type { Snippet } from 'svelte'
  import { Badge, Button, Heading, PillTabs, Text } from 'eigen-sdk/official/ui'
  import { basesOf, dayBar, type Persona, type PersonaBasis, type PersonaLine } from '../../../personas/types'
  import { m } from '../../../ui/m'
  import BasisBadge from './basis-badge.svelte'
  import Portrait from './portrait.svelte'

  /** One persona: who they are, their day, what they read and think, and how to reach them. */
  let { persona, canEdit, onEdit }: { persona: Persona; canEdit: boolean; onEdit: (section: PersonaSection) => void } = $props()

  type Show = 'all' | 'known' | 'guess'
  let show = $state<Show>('all')
  let copied = $state(false)
  let copyFailed = $state(false)

  const bases = $derived(basesOf(persona))
  const guesses = $derived(bases.filter((b) => b === 'guess').length)
  const bar = $derived(dayBar(persona))
  const reachable = $derived(persona.day.some((d) => d.reach))
  const dim = (basis: PersonaBasis) => ((show === 'known' && basis === 'guess') || (show === 'guess' && basis !== 'guess') ? 'opacity-25' : '')

  async function copyQuestions() {
    copyFailed = false
    try {
      await navigator.clipboard.writeText(persona.questions.join('\n'))
      copied = true
      setTimeout(() => (copied = false), 2000)
    } catch {
      copyFailed = true
    }
  }
</script>

{#snippet card(section: PersonaSection, title: string, body: Snippet, note = '')}
  <section class="flex min-w-0 flex-col gap-3 rounded-lg bg-card p-4 text-card-foreground @3xl:p-6" data-testid="persona-{section}">
    <div class="flex items-start justify-between gap-3">
      <div class="flex min-w-0 flex-col gap-1">
        <Heading level={2} as="h3">{title}</Heading>
        {#if note}<Text as="p" size="small" tone="muted" class="max-w-prose">{note}</Text>{/if}
      </div>
      {#if canEdit}
        <Button variant="ghost" size="xs" aria-label={m.brand_persona_edit_section({ section: title })} onclick={() => onEdit(section)}>{m.brand_persona_edit()}</Button>
      {/if}
    </div>
    {@render body()}
  </section>
{/snippet}

{#snippet nothing()}
  <Text as="p" tone="muted">{m.brand_persona_nothing_yet()}</Text>
{/snippet}

{#snippet lines(rows: PersonaLine[])}
  {#if rows.length === 0}
    {@render nothing()}
  {:else}
    <ul class="flex flex-col divide-y divide-border">
      {#each rows as line, i (i)}
        <li class="flex items-center justify-between gap-4 py-3 transition-opacity first:pt-0 last:pb-0 {dim(line.basis)}">
          <div class="flex min-w-0 flex-col gap-0.5">
            <Text as="p">{line.text}</Text>
            {#if line.source}<Text as="p" size="small" tone="muted">{line.source}</Text>{/if}
          </div>
          <BasisBadge basis={line.basis} />
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet dayCard()}
  {#if persona.day.length === 0}
    {@render nothing()}
  {:else}
    <div class="flex flex-col gap-1.5" aria-hidden="true">
      <div class="flex h-9 gap-0.5">
        {#each persona.day as row, i (i)}
          <span
            class="min-w-1 rounded-sm transition-opacity {row.reach ? 'bg-[var(--tone-yellow)]' : 'bg-foreground/15'} {dim(row.basis)}"
            style="flex: {bar.lengths[i]} 1 0"
            title="{row.time} {row.text}"
          ></span>
        {/each}
      </div>
      <div class="flex items-center justify-between gap-2">
        <Text size="mono" tone="muted">{persona.day[0]!.time}</Text>
        {#if reachable}<Text size="small" tone="muted">{m.brand_persona_yellow({ name: persona.name })}</Text>{/if}
        <Text size="mono" tone="muted">{bar.end}</Text>
      </div>
    </div>
    <ul class="flex flex-col divide-y divide-border">
      {#each persona.day as row, i (i)}
        <li class="flex items-start gap-3 py-3 transition-opacity last:pb-0 {dim(row.basis)}">
          <Text as="time" size="mono" tone="muted" class="h-6 w-11 shrink-0">{row.time}</Text>
          <div class="flex min-w-0 flex-1 flex-col gap-2 @lg:flex-row @lg:items-start @lg:justify-between @lg:gap-4">
            <div class="flex min-w-0 flex-col gap-0.5">
              <div class="flex min-h-6 flex-wrap items-center gap-x-2.5 gap-y-1">
                <Text as="p">{row.text}</Text>
                {#if row.reach}<Badge class="bg-(--tone-yellow) text-(--tone-ink)">{row.reach}</Badge>{/if}
              </div>
              {#if row.source}<Text as="p" size="small" tone="muted">{row.source}</Text>{/if}
            </div>
            <BasisBadge basis={row.basis} />
          </div>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet reads()}{@render lines(persona.reads)}{/snippet}
{#snippet mind()}{@render lines(persona.mind)}{/snippet}
{#snippet timing()}{@render lines(persona.timing)}{/snippet}

{#snippet start()}
  {#if !persona.opener && !persona.avoid}
    {@render nothing()}
  {/if}
  {#if persona.opener}
    <Text as="p" class="rounded-md bg-muted p-4">{m.brand_persona_quoted({ text: persona.opener })}</Text>
  {/if}
  {#if persona.avoid}
    <div class="flex flex-col gap-0.5">
      <Text as="p" size="small" tone="muted">{m.brand_persona_avoid()}</Text>
      <Text as="p">{persona.avoid}</Text>
    </div>
  {/if}
{/snippet}

{#snippet questions()}
  {#if persona.questions.length === 0}
    {@render nothing()}
  {:else}
    <ol class="flex flex-col divide-y divide-border">
      {#each persona.questions as question, i (i)}
        <li class="flex items-start gap-3 py-3 first:pt-0">
          <Text size="mono" tone="muted" class="h-5 shrink-0">{i + 1}</Text>
          <Text as="p">{question}</Text>
        </li>
      {/each}
    </ol>
    <div class="flex flex-wrap items-center gap-3">
      <Button onclick={() => void copyQuestions()}>{copied ? m.brand_persona_copied() : m.brand_persona_copy_questions()}</Button>
      {#if copyFailed}<Text as="p" size="small" tone="destructive" role="alert">{m.brand_persona_copy_failed()}</Text>{/if}
    </div>
  {/if}
{/snippet}

<div class="flex flex-col gap-6" data-testid="persona-view">
  <section class="relative grid gap-6 rounded-lg bg-card p-4 text-card-foreground @xl:grid-cols-[11rem_minmax(0,1fr)] @3xl:p-6 @5xl:grid-cols-[13.75rem_minmax(0,1fr)]" data-testid="persona-about">
    <Portrait portrait={persona.portrait} class="aspect-square w-full max-w-44 rounded-lg @5xl:max-w-none" />
    <div class="flex min-w-0 flex-col gap-4">
      <div class="flex items-start justify-between gap-3">
        <div class="flex min-w-0 flex-col gap-0.5">
          <Heading level={1} as="h2">{persona.age === null ? persona.name : m.brand_persona_name_age({ name: persona.name, age: persona.age })}</Heading>
          {#if persona.role}<Text as="p" tone="muted">{persona.role}</Text>{/if}
        </div>
        {#if canEdit}
          <Button variant="ghost" size="xs" aria-label={m.brand_persona_edit_section({ section: persona.name })} onclick={() => onEdit('about')}>{m.brand_persona_edit()}</Button>
        {/if}
      </div>
      {#if persona.quote.text}
        <div class="flex flex-col items-start gap-2 transition-opacity {dim(persona.quote.basis)}">
          <Heading level={1} as="div" class="text-balance">{m.brand_persona_quoted({ text: persona.quote.text })}</Heading>
          <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <BasisBadge basis={persona.quote.basis} />
            {#if persona.quote.source}<Text as="p" size="small" tone="muted">{persona.quote.source}</Text>{/if}
          </div>
        </div>
      {/if}
      {#if persona.bio}<Text as="p" class="max-w-prose">{persona.bio}</Text>{/if}
      {#if persona.facts.length > 0}
        <dl class="grid gap-x-6 gap-y-3 @3xl:grid-cols-3">
          {#each persona.facts as fact, i (i)}
            <div class="flex min-w-0 flex-col gap-0.5">
              <Text as="dt" size="small" tone="muted">{fact.label}</Text>
              <Text as="dd">{fact.text}</Text>
            </div>
          {/each}
        </dl>
      {/if}
    </div>
  </section>

  <PillTabs
    role="group"
    label={m.brand_persona_show()}
    tabs={[
      { id: 'all', label: m.brand_persona_show_all(), count: bases.length },
      { id: 'known', label: m.brand_persona_show_known(), count: bases.length - guesses },
      { id: 'guess', label: m.brand_persona_show_guesses(), count: guesses },
    ]}
    current={show}
    onselect={(id) => (show = id as Show)}
  />

  {@render card('day', m.brand_persona_day(), dayCard, persona.dayNote)}
  <div class="grid gap-6 @5xl:grid-cols-2">
    {@render card('reads', m.brand_persona_reads(), reads)}
    {@render card('mind', m.brand_persona_mind({ name: persona.name }), mind)}
    {@render card('timing', m.brand_persona_timing(), timing)}
    {@render card('start', m.brand_persona_start(), start, persona.channel)}
  </div>
  {@render card('questions', m.brand_persona_questions(), questions, m.brand_persona_questions_hint())}
</div>
