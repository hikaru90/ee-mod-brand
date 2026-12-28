<script lang="ts">
  import { Button, Dialog, ErrorNotice, Input, Label, PillTabs, Text, Textarea, uiLocale, type ShownError } from 'eigen-sdk/official/ui'
  import type { PersonaApi } from '../../../personas/persona-api'
  import { PERSONA_RELATIONS, type Persona, type PersonaPortrait, type PersonaRelation } from '../../../personas/types'
  import { m } from '../../../ui/m'
  import { brandShownError } from '../brand-errors'
  import { relationLabel } from './relation'

  /** A new persona: the AI writes a first draft from the guideline (every line a guess), or it starts empty. */
  let { api, portrait, onAdded, onClose }: { api: PersonaApi; portrait: PersonaPortrait; onAdded: (persona: Persona) => void; onClose: () => void } = $props()

  let name = $state('')
  let role = $state('')
  let about = $state('')
  let relation = $state<PersonaRelation>('buys_first')
  let busy = $state<'draft' | 'empty' | null>(null)
  let error = $state<ShownError | null>(null)
  const ready = $derived(name.trim() !== '' && role.trim() !== '')

  async function add(how: 'draft' | 'empty') {
    busy = how
    error = null
    try {
      const known = { name: name.trim(), role: role.trim() }
      const draft = how === 'draft' ? await api.draft({ ...known, about: about.trim(), locale: uiLocale() }) : { bio: about.trim().slice(0, 600) }
      onAdded(await api.create({ ...draft, ...known, relation, portrait }))
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = null
    }
  }
</script>

<Dialog.Root open onOpenChange={(open) => !open && onClose()}>
  <Dialog.Content>
    <form
      class="flex min-w-0 flex-col gap-4"
      onsubmit={(e) => {
        e.preventDefault()
        void add('draft')
      }}
    >
      <Dialog.Header>
        <Dialog.Title>{m.brand_persona_new()}</Dialog.Title>
        <Dialog.Description>{m.brand_persona_new_hint()}</Dialog.Description>
      </Dialog.Header>
      <div class="flex flex-col gap-1.5">
        <Label for="persona-name">{m.brand_persona_name()}</Label>
        <Input id="persona-name" bind:value={name} required maxlength={60} />
        <Text as="p" size="small" tone="muted">{m.brand_persona_name_hint()}</Text>
      </div>
      <div class="flex flex-col gap-1.5">
        <Label for="persona-role">{m.brand_persona_role()}</Label>
        <Input id="persona-role" bind:value={role} required maxlength={120} placeholder={m.brand_persona_role_placeholder()} />
      </div>
      <div class="flex flex-col gap-1.5">
        <Text size="small" tone="muted">{m.brand_persona_relation()}</Text>
        <PillTabs role="group" label={m.brand_persona_relation()} tabs={PERSONA_RELATIONS.map((id) => ({ id, label: relationLabel(id) }))} current={relation} onselect={(id) => (relation = id)} />
      </div>
      <div class="flex flex-col gap-1.5">
        <Label for="persona-known">{m.brand_persona_known()}</Label>
        <Textarea id="persona-known" rows={3} maxlength={1000} bind:value={about} />
      </div>
      {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Adding a persona (Brand › Personas)" />{/if}
      <Dialog.Footer>
        <Button variant="ghost" onclick={onClose}>{m.brand_persona_cancel()}</Button>
        <Button variant="outline" disabled={!ready || busy !== null} onclick={() => void add('empty')}>{m.brand_persona_start_empty()}</Button>
        <Button type="submit" disabled={!ready || busy !== null}>{busy === 'draft' ? m.brand_persona_drafting() : m.brand_persona_draft()}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
