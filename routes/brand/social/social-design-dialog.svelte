<script lang="ts">
  import { Button, Dialog, ErrorNotice, Input, Label, NativeSelect, PillTabs, Switch, Text, Textarea, uiLocale, type ShownError } from 'eigen-sdk/official/ui'
  import type { DesignApi } from '../../../design/design-api'
  import { samplesOf } from '../../../design/expand'
  import { canvasOf, drawn, layoutCanvas, type DesignView } from '../../../design/view'
  import { SOCIAL_MAX_IMAGES, SOCIAL_NETWORK_LABELS, SOCIAL_NETWORKS, socialFormat, type SocialDesign, type SocialFormatId, type SocialNetwork, type SocialPost } from '../../../social/types'
  import { formatTabs } from '../../../ui/design/labels'
  import Piece from '../../../ui/design/piece.svelte'
  import { m } from '../../../ui/m'
  import { brandShownError } from '../brand-errors'

  /**
   * A post from the design system: pick a layout, write its texts, see it as it will look. Saving draws and
   * checks it on the server. With `post` it changes a post that was made this way.
   */
  let {
    view,
    api,
    post = null,
    layout: wanted = null,
    onSaved,
    onClose,
  }: { view: DesignView; api: DesignApi; post?: SocialPost | null; layout?: string | null; onSaved: (post: SocialPost) => void; onClose: () => void } = $props()

  type Slide = SocialDesign['slides'][number]
  // svelte-ignore state_referenced_locally
  const layouts = view.design.layouts.filter((l) => l.channel === 'canvas')
  const slideOf = (id: string, kept: Record<string, string> = {}): Slide => {
    const layout = layouts.find((l) => l.id === id)!
    const samples = samplesOf(layout)
    return { layout: id, slots: Object.fromEntries(Object.entries(samples).map(([slot, sample]) => [slot, kept[slot] ?? sample])) }
  }

  // The dialog is opened anew for every post, so its fields start from it once.
  // svelte-ignore state_referenced_locally
  let slides = $state<Slide[]>(
    post?.design ? structuredClone($state.snapshot(post.design.slides) as Slide[]) : [slideOf((layouts.find((l) => l.id === wanted) ?? layouts[0]!).id)],
  )
  // svelte-ignore state_referenced_locally
  let format = $state<SocialFormatId>(post?.design?.format ?? 'portrait')
  // svelte-ignore state_referenced_locally
  let motion = $state(post?.design?.motion ?? false)
  let title = $state('')
  let networks = $state<SocialNetwork[]>(['instagram', 'linkedin'])
  let at = $state(0)
  let busy = $state(false)
  let error = $state<ShownError | null>(null)

  const slide = $derived(slides[at]!)
  const layout = $derived('layout' in slide ? (layouts.find((l) => l.id === slide.layout) ?? null) : null)
  const size = $derived(socialFormat(format))
  const picture = $derived.by(() => {
    const now = $state.snapshot(slide) as Slide
    return drawn(() => {
      if ('html' in now) return canvasOf(view, now.html, format, motion)
      return layout ? layoutCanvas(view, layout, format, now.slots, motion) : canvasOf(view, '', format)
    }, uiLocale())
  })
  const WIDTH: Record<SocialFormatId, string> = { portrait: 'max-w-72', square: 'max-w-80', story: 'max-w-56', landscape: 'max-w-full' }

  function pickLayout(id: string) {
    const samples = layout ? samplesOf(layout) : {}
    // Words someone wrote come along; the old layout's example words don't.
    const written = 'slots' in slide ? Object.fromEntries(Object.entries(slide.slots).filter(([k, v]) => v !== samples[k])) : {}
    slides[at] = slideOf(id, written)
  }
  function addSlide() {
    slides = [...slides, slideOf(layout?.id ?? layouts[0]!.id)]
    at = slides.length - 1
    motion = false
  }
  function removeSlide() {
    slides = slides.filter((_, i) => i !== at)
    at = Math.max(0, at - 1)
  }
  function toggle(n: SocialNetwork) {
    networks = networks.includes(n) ? networks.filter((x) => x !== n) : SOCIAL_NETWORKS.filter((x) => x === n || networks.includes(x))
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    busy = true
    error = null
    try {
      const design = { format, motion, slides: $state.snapshot(slides) as Slide[] }
      onSaved(await api.post(post ? { postId: post.id, ...design } : { title: title.trim(), networks, ...design }))
      onClose()
    } catch (err) {
      error = brandShownError(err)
    } finally {
      busy = false
    }
  }
</script>

<Dialog.Root open onOpenChange={(open) => !open && !busy && onClose()}>
  <Dialog.Content class="max-w-4xl">
    <form class="@container flex min-w-0 flex-col gap-4" onsubmit={submit} data-testid="social-design-dialog">
      <Dialog.Header>
        <Dialog.Title>{post ? m.brand_social_design_change() : m.brand_social_design_new()}</Dialog.Title>
        <Dialog.Description>{m.brand_social_design_hint()}</Dialog.Description>
      </Dialog.Header>
      <PillTabs role="group" label={m.brand_design_format()} tabs={formatTabs()} current={format} onselect={(id) => (format = id)} />
      <div class="grid gap-6 @2xl:grid-cols-2">
        <div class="flex min-w-0 flex-col gap-3">
          <div class="flex w-full items-center justify-center rounded-xl bg-muted p-4">
            <div class="w-full overflow-hidden rounded-lg {WIDTH[format]}">
              {#if picture.html}<Piece html={picture.html} width={size.width} height={size.height} title={m.brand_social_design_preview()} />
              {:else}<Text as="p" size="small" tone="muted">{picture.problem}</Text>{/if}
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            {#if slides.length > 1}
              <PillTabs role="group" label={m.brand_social_design_pictures()} tabs={slides.map((_, i) => ({ id: String(i), label: String(i + 1) }))} current={String(at)} onselect={(id) => (at = Number(id))} />
              <Button type="button" variant="ghost" onclick={removeSlide}>{m.brand_social_design_remove_picture()}</Button>
            {/if}
            {#if slides.length < SOCIAL_MAX_IMAGES}
              <Button type="button" variant="ghost" onclick={addSlide}>{m.brand_social_design_add_picture()}</Button>
            {/if}
          </div>
        </div>
        <div class="flex min-w-0 flex-col gap-4">
          {#if 'html' in slide}
            <Text as="p" tone="muted">{m.brand_social_design_free()}</Text>
          {/if}
          <div class="flex flex-col gap-1.5">
            <Label for="design-layout">{m.brand_social_design_layout()}</Label>
            <NativeSelect id="design-layout" value={layout?.id ?? ''} onchange={(e) => pickLayout(e.currentTarget.value)}>
              {#if !layout}<option value="" disabled>{m.brand_social_design_own()}</option>{/if}
              {#each layouts as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
            </NativeSelect>
            {#if layout?.use}<Text as="p" size="small" tone="muted">{layout.use}</Text>{/if}
          </div>
          {#if layout && 'slots' in slide}
            {#each layout.slots as slot (`${at}-${layout.id}-${slot.id}`)}
              <div class="flex flex-col gap-1.5">
                <Label for={`design-slot-${slot.id}`}>{slot.label}</Label>
                <Textarea id={`design-slot-${slot.id}`} rows={2} maxlength={600} bind:value={slide.slots[slot.id]} />
              </div>
            {/each}
          {/if}
          <div class="flex items-center justify-between gap-3">
            <div class="flex min-w-0 flex-col gap-0.5">
              <Label for="design-motion">{m.brand_social_design_motion()}</Label>
              <Text as="p" size="small" tone="muted">{slides.length > 1 ? m.brand_social_design_motion_single() : m.brand_social_design_motion_hint()}</Text>
            </div>
            <Switch id="design-motion" disabled={slides.length > 1} bind:checked={motion} />
          </div>
          {#if !post}
            <div class="flex flex-col gap-1.5">
              <Label for="design-title">{m.brand_social_title()}</Label>
              <Input id="design-title" bind:value={title} required maxlength={120} />
            </div>
            <div class="flex flex-col gap-2">
              <span class="text-sm font-medium" id="design-networks">{m.brand_social_networks()}</span>
              <div class="flex flex-wrap items-center gap-2" role="group" aria-labelledby="design-networks">
                {#each SOCIAL_NETWORKS as n (n)}
                  <Button type="button" variant={networks.includes(n) ? 'secondary' : 'ghost'} aria-pressed={networks.includes(n)} onclick={() => toggle(n)}>{SOCIAL_NETWORK_LABELS[n]}</Button>
                {/each}
              </div>
            </div>
          {/if}
        </div>
      </div>
      {#if error}<ErrorNotice error={error.error} agent={error.agent} attempted="Designing a social post (Brand › Social)" />{/if}
      <Dialog.Footer>
        <Button type="button" variant="ghost" disabled={busy} onclick={onClose}>{m.brand_persona_cancel()}</Button>
        <Button type="submit" disabled={busy || picture.html === null || (!post && (networks.length === 0 || title.trim() === ''))}>
          {busy ? (motion ? m.brand_social_design_filming() : m.brand_social_design_drawing()) : post ? m.brand_social_design_redraw() : m.brand_social_design_make()}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
