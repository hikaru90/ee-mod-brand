<script lang="ts">
  import { AlertDialog, Button, cn, Empty, ErrorNotice, Item, replaceState, SectionHeader, type ShownError } from 'eigen-sdk/official/ui'
  import { personaApi, type PersonaApi } from '../../../personas/persona-api'
  import { PERSONA_PORTRAITS, PERSONA_RELATIONS, type Persona } from '../../../personas/types'
  import { m } from '../../../ui/m'
  import { brandShownError } from '../brand-errors'
  import PersonaEditDialog from './persona-edit-dialog.svelte'
  import PersonaNewDialog from './persona-new-dialog.svelte'
  import PersonaView, { type PersonaSection } from './persona-view.svelte'
  import Portrait from './portrait.svelte'
  import { relationLabel } from './relation'

  let {
    personas: initial,
    canEdit,
    selected: initialSelected = null,
    api = personaApi(m.brand_persona_what()),
  }: { personas: Persona[]; canEdit: boolean; selected?: string | null; api?: PersonaApi } = $props()

  // svelte-ignore state_referenced_locally
  let personas = $state.raw<Persona[]>(initial)
  // svelte-ignore state_referenced_locally
  let currentId = $state<string | null>(initialSelected)
  let editing = $state<PersonaSection | null>(null)
  let adding = $state(false)
  let deleting = $state(false)
  let busy = $state(false)
  let error = $state<ShownError | null>(null)

  const current = $derived(personas.find((p) => p.id === currentId) ?? personas[0] ?? null)
  /** A new persona gets a face nobody has yet. */
  const freshPortrait = $derived(PERSONA_PORTRAITS.find((id) => !personas.some((p) => p.portrait === id)) ?? PERSONA_PORTRAITS[0])

  /** Opens a persona and keeps the address on them (?p=), so a reload or a sent link shows the same one. */
  function select(id: string | null) {
    currentId = id
    const url = new URL(window.location.href)
    if (id) url.searchParams.set('p', id)
    else url.searchParams.delete('p')
    replaceState(url, {})
  }

  function keep(persona: Persona) {
    const rest = personas.some((p) => p.id === persona.id) ? personas.map((p) => (p.id === persona.id ? persona : p)) : [...personas, persona]
    personas = rest.toSorted((a, b) => PERSONA_RELATIONS.indexOf(a.relation) - PERSONA_RELATIONS.indexOf(b.relation) || a.createdAt.localeCompare(b.createdAt))
  }

  async function remove(persona: Persona) {
    busy = true
    error = null
    try {
      await api.remove(persona.id)
      personas = personas.filter((p) => p.id !== persona.id)
      select(null)
      deleting = false
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }
</script>

<div class="@container flex w-full flex-col gap-6 pb-8" data-testid="personas">
  <SectionHeader title={m.brand_persona_heading()} description={m.brand_persona_intro()}>
    {#snippet actions()}
      {#if canEdit && personas.length > 0}<Button variant="outline" onclick={() => (adding = true)}>{m.brand_persona_new()}</Button>{/if}
    {/snippet}
  </SectionHeader>

  {#if current}
    <div class="grid gap-3 @2xl:grid-cols-3" role="group" aria-label={m.brand_tab_personas()}>
      {#each personas as persona (persona.id)}
        {@const on = persona.id === current.id}
        <Item.Root variant="outline" class={cn('flex-nowrap text-left', on && 'border-foreground bg-card ring-1 ring-foreground')}>
          {#snippet child({ props })}
            <button {...props} type="button" aria-pressed={on} onclick={() => select(persona.id)}>
              <Portrait portrait={persona.portrait} class="size-12 shrink-0 rounded-full" />
              <Item.Content class="min-w-0">
                <Item.Title>{persona.name}</Item.Title>
                <Item.Description>{persona.role}</Item.Description>
                <Item.Description>{relationLabel(persona.relation)}</Item.Description>
              </Item.Content>
            </button>
          {/snippet}
        </Item.Root>
      {/each}
    </div>
    {#key current.id}
      <PersonaView persona={current} {canEdit} onEdit={(section) => (editing = section)} />
    {/key}
  {:else}
    <Empty.Root class="bg-card">
      <Empty.Header>
        <Empty.Title>{m.brand_persona_empty_title()}</Empty.Title>
        <Empty.Description>{canEdit ? m.brand_persona_empty_body() : m.brand_persona_empty_member()}</Empty.Description>
      </Empty.Header>
      {#if canEdit}
        <Empty.Content><Button onclick={() => (adding = true)}>{m.brand_persona_new()}</Button></Empty.Content>
      {/if}
    </Empty.Root>
  {/if}
</div>

{#if adding}
  <PersonaNewDialog
    {api}
    portrait={freshPortrait}
    onClose={() => (adding = false)}
    onAdded={(persona) => {
      keep(persona)
      select(persona.id)
      adding = false
    }}
  />
{/if}

{#if editing && current}
  <PersonaEditDialog
    {api}
    persona={current}
    section={editing}
    onClose={() => (editing = null)}
    onSaved={(persona) => {
      keep(persona)
      select(persona.id)
      editing = null
    }}
    onDelete={() => {
      editing = null
      error = null
      deleting = true
    }}
  />
{/if}

{#if current}
  <AlertDialog.Root bind:open={deleting}>
    <AlertDialog.Content>
      <AlertDialog.Header>
        <AlertDialog.Title>{m.brand_persona_delete_title({ name: current.name })}</AlertDialog.Title>
        <AlertDialog.Description>{m.brand_persona_delete_body()}</AlertDialog.Description>
      </AlertDialog.Header>
      {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Deleting a persona (Brand › Personas)" />{/if}
      <AlertDialog.Footer>
        <AlertDialog.Cancel>{m.brand_persona_cancel()}</AlertDialog.Cancel>
        <Button variant="destructive" disabled={busy} onclick={() => void remove(current)}>{m.brand_persona_delete()}</Button>
      </AlertDialog.Footer>
    </AlertDialog.Content>
  </AlertDialog.Root>
{/if}
