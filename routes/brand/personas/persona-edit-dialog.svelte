<script lang="ts">
  import X from '@lucide/svelte/icons/x'
  import { Button, Dialog, ErrorNotice, Input, Label, NativeSelect, PillTabs, Text, Textarea, type ShownError } from 'eigen-sdk/official/ui'
  import type { PersonaApi } from '../../../personas/persona-api'
  import { PERSONA_BASES, PERSONA_LIMITS, PERSONA_PORTRAITS, PERSONA_RELATIONS, type Persona, type PersonaBasis, type PersonaPatch } from '../../../personas/types'
  import { m } from '../../../ui/m'
  import { brandShownError } from '../brand-errors'
  import type { PersonaSection } from './persona-view.svelte'
  import Portrait from './portrait.svelte'
  import { relationLabel } from './relation'

  /**
   * One card of a persona, edited. A line that was a guess becomes something we know by changing what it
   * rests on and saying where it was heard. The dialog opens fresh each time, so it starts from what is saved.
   */
  let {
    api,
    persona,
    section,
    onSaved,
    onDelete,
    onClose,
  }: { api: PersonaApi; persona: Persona; section: PersonaSection; onSaved: (persona: Persona) => void; onDelete: () => void; onClose: () => void } = $props()

  type LineKey = 'reads' | 'mind' | 'timing'
  // svelte-ignore state_referenced_locally
  let draft = $state(structuredClone(persona))
  // svelte-ignore state_referenced_locally
  let age = $state(persona.age === null ? '' : String(persona.age))
  let busy = $state(false)
  let error = $state<ShownError | null>(null)

  const title = $derived(
    {
      about: persona.name,
      day: m.brand_persona_day(),
      reads: m.brand_persona_reads(),
      mind: m.brand_persona_mind({ name: persona.name }),
      timing: m.brand_persona_timing(),
      start: m.brand_persona_start(),
      questions: m.brand_persona_questions(),
    }[section],
  )
  const basisLabel: Record<PersonaBasis, () => string> = {
    first_hand: () => m.brand_persona_basis_first_hand(),
    study: () => m.brand_persona_basis_study(),
    guess: () => m.brand_persona_basis_guess(),
  }

  /** "9:30" → "09:30"; anything else stays for the field's own check. */
  const clock = (value: string): string => (/^\d:[0-5]\d$/.test(value.trim()) ? `0${value.trim()}` : value.trim())
  /** Rows nobody wrote in are left out. */
  const written = <T extends { text: string }>(rows: T[]): T[] => rows.filter((r) => r.text.trim() !== '')

  function changes(): PersonaPatch {
    switch (section) {
      case 'about':
        return {
          name: draft.name,
          age: age.trim() ? Number(age) : null,
          role: draft.role,
          relation: draft.relation,
          portrait: draft.portrait,
          quote: draft.quote,
          bio: draft.bio,
          facts: written(draft.facts),
        }
      case 'day':
        return { day: written(draft.day).map((r) => ({ ...r, time: clock(r.time) })), dayEnd: clock(draft.dayEnd), dayNote: draft.dayNote }
      case 'start':
        return { channel: draft.channel, opener: draft.opener, avoid: draft.avoid }
      case 'questions':
        return { questions: draft.questions.filter((q) => q.trim() !== '') }
      default:
        return { [section]: written(draft[section]) }
    }
  }

  async function save(e: SubmitEvent) {
    e.preventDefault()
    busy = true
    error = null
    try {
      onSaved(await api.update(persona.id, $state.snapshot(changes()) as PersonaPatch))
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }
</script>

{#snippet restsOn(row: { basis: PersonaBasis; source: string })}
  <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
    <NativeSelect bind:value={row.basis} aria-label={m.brand_persona_rests_on()} containerClass="sm:w-40 sm:shrink-0">
      {#each PERSONA_BASES as basis (basis)}<option value={basis}>{basisLabel[basis]()}</option>{/each}
    </NativeSelect>
    <Input bind:value={row.source} containerClass="flex-1" aria-label={m.brand_persona_source()} placeholder={m.brand_persona_source_placeholder()} required={row.basis !== 'guess'} maxlength={300} />
  </div>
{/snippet}

{#snippet removeRow(onclick: () => void)}
  <Button variant="ghost" size="icon" aria-label={m.brand_persona_remove_line()} title={m.brand_persona_remove_line()} {onclick}><X aria-hidden="true" /></Button>
{/snippet}

{#snippet addRow(full: boolean, onclick: () => void)}
  <Button variant="outline" class="self-start" disabled={full} {onclick}>{m.brand_persona_add_line()}</Button>
{/snippet}

<Dialog.Root open onOpenChange={(open) => !open && onClose()}>
  <Dialog.Content class="max-w-2xl">
    <form class="flex min-w-0 flex-col gap-4" onsubmit={save}>
      <Dialog.Header>
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Description>{section === 'start' || section === 'questions' ? m.brand_persona_edit_plain_hint() : m.brand_persona_edit_hint()}</Dialog.Description>
      </Dialog.Header>

      {#if section === 'about'}
        <div class="flex flex-col gap-1.5">
          <Text size="small" tone="muted">{m.brand_persona_portrait()}</Text>
          <div class="flex flex-wrap items-center gap-2" role="group" aria-label={m.brand_persona_portrait()}>
            {#each PERSONA_PORTRAITS as id, i (id)}
              <Button
                variant="ghost"
                size="icon"
                class={draft.portrait === id ? 'rounded-full ring-2 ring-foreground' : 'rounded-full'}
                aria-pressed={draft.portrait === id}
                aria-label={m.brand_persona_portrait_n({ n: i + 1 })}
                onclick={() => (draft.portrait = id)}><Portrait portrait={id} class="size-8 rounded-full" /></Button
              >
            {/each}
          </div>
        </div>
        <div class="grid gap-4 sm:grid-cols-[minmax(0,1fr)_6rem]">
          <div class="flex flex-col gap-1.5"><Label for="persona-name">{m.brand_persona_name()}</Label><Input id="persona-name" bind:value={draft.name} required maxlength={60} /></div>
          <div class="flex flex-col gap-1.5"><Label for="persona-age">{m.brand_persona_age()}</Label><Input id="persona-age" bind:value={age} inputmode="numeric" pattern="[1-9][0-9]" dictation={false} /></div>
        </div>
        <div class="flex flex-col gap-1.5"><Label for="persona-role">{m.brand_persona_role()}</Label><Input id="persona-role" bind:value={draft.role} maxlength={120} /></div>
        <div class="flex flex-col gap-1.5">
          <Text size="small" tone="muted">{m.brand_persona_relation()}</Text>
          <PillTabs role="group" label={m.brand_persona_relation()} tabs={PERSONA_RELATIONS.map((id) => ({ id, label: relationLabel(id) }))} current={draft.relation} onselect={(id) => (draft.relation = id)} />
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="persona-quote">{m.brand_persona_quote()}</Label>
          <Textarea id="persona-quote" rows={2} bind:value={draft.quote.text} maxlength={600} />
          {@render restsOn(draft.quote)}
        </div>
        <div class="flex flex-col gap-1.5"><Label for="persona-bio">{m.brand_persona_bio()}</Label><Textarea id="persona-bio" rows={3} bind:value={draft.bio} maxlength={600} /></div>
        <div class="flex flex-col gap-2">
          <Text size="small" tone="muted">{m.brand_persona_facts()}</Text>
          {#each draft.facts as fact, i (i)}
            <div class="flex items-center gap-2">
              <Input bind:value={fact.label} containerClass="w-2/5" aria-label={m.brand_persona_fact_label()} placeholder={m.brand_persona_fact_label()} required={fact.text.trim() !== ''} maxlength={60} />
              <Input bind:value={fact.text} containerClass="flex-1" aria-label={m.brand_persona_fact_text()} placeholder={m.brand_persona_fact_text()} maxlength={300} />
              {@render removeRow(() => draft.facts.splice(i, 1))}
            </div>
          {/each}
          {@render addRow(draft.facts.length >= PERSONA_LIMITS.facts, () => draft.facts.push({ label: '', text: '' }))}
        </div>
      {:else if section === 'day'}
        {#each draft.day as row, i (i)}
          <div class="flex flex-col gap-2 rounded-md bg-muted p-3">
            <div class="flex items-center gap-2">
              <Input bind:value={row.time} class="w-20 shrink-0" dictation={false} inputmode="numeric" pattern="([01]?[0-9]|2[0-3]):[0-5][0-9]" placeholder="09:30" required={row.text.trim() !== ''} aria-label={m.brand_persona_time()} />
              <Input bind:value={row.text} containerClass="flex-1" aria-label={m.brand_persona_line()} maxlength={300} />
              {@render removeRow(() => draft.day.splice(i, 1))}
            </div>
            {@render restsOn(row)}
            <Input bind:value={row.reach} aria-label={m.brand_persona_reach()} placeholder={m.brand_persona_reach_placeholder()} maxlength={40} />
          </div>
        {/each}
        {@render addRow(draft.day.length >= PERSONA_LIMITS.day, () => draft.day.push({ time: '', text: '', basis: 'guess', source: '', reach: '' }))}
        <div class="flex flex-col gap-1.5"><Label for="persona-day-end">{m.brand_persona_day_end()}</Label><Input id="persona-day-end" class="w-20" dictation={false} bind:value={draft.dayEnd} inputmode="numeric" pattern="([01]?[0-9]|2[0-3]):[0-5][0-9]" placeholder="22:00" /></div>
        <div class="flex flex-col gap-1.5"><Label for="persona-day-note">{m.brand_persona_day_note()}</Label><Textarea id="persona-day-note" rows={2} bind:value={draft.dayNote} maxlength={600} /></div>
      {:else if section === 'start'}
        <div class="flex flex-col gap-1.5"><Label for="persona-channel">{m.brand_persona_channel()}</Label><Input id="persona-channel" bind:value={draft.channel} maxlength={600} /></div>
        <div class="flex flex-col gap-1.5"><Label for="persona-opener">{m.brand_persona_opener()}</Label><Textarea id="persona-opener" rows={2} bind:value={draft.opener} maxlength={600} /></div>
        <div class="flex flex-col gap-1.5"><Label for="persona-avoid">{m.brand_persona_avoid()}</Label><Textarea id="persona-avoid" rows={2} bind:value={draft.avoid} maxlength={600} /></div>
      {:else if section === 'questions'}
        {#each draft.questions as _, i (i)}
          <div class="flex items-center gap-2">
            <Input bind:value={draft.questions[i]} containerClass="flex-1" aria-label={m.brand_persona_question_n({ n: i + 1 })} maxlength={300} />
            {@render removeRow(() => draft.questions.splice(i, 1))}
          </div>
        {/each}
        {@render addRow(draft.questions.length >= PERSONA_LIMITS.questions, () => draft.questions.push(''))}
      {:else}
        {@const rows = draft[section as LineKey]}
        {#each rows as row, i (i)}
          <div class="flex flex-col gap-2 rounded-md bg-muted p-3">
            <div class="flex items-center gap-2">
              <Input bind:value={row.text} containerClass="flex-1" aria-label={m.brand_persona_line()} maxlength={300} />
              {@render removeRow(() => rows.splice(i, 1))}
            </div>
            {@render restsOn(row)}
          </div>
        {/each}
        {@render addRow(rows.length >= PERSONA_LIMITS.lines, () => rows.push({ text: '', basis: 'guess', source: '' }))}
      {/if}

      {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Changing a persona (Brand › Personas)" />{/if}
      <Dialog.Footer>
        {#if section === 'about'}<Button variant="ghost" class="text-destructive sm:mr-auto" onclick={onDelete}>{m.brand_persona_delete_ellipsis()}</Button>{/if}
        <Button variant="ghost" onclick={onClose}>{m.brand_persona_cancel()}</Button>
        <Button type="submit" disabled={busy}>{busy ? m.brand_persona_saving() : m.brand_persona_save()}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
