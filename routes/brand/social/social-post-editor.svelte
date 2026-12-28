<script lang="ts">
  import { Heading, NativeSelect, Text } from 'eigen-sdk/official/ui'
  import type { PdfPages } from './social-pdf'
  import { resolve } from 'eigen-sdk/official/ui'
  import { ErrorNotice } from 'eigen-sdk/official/ui'
  import { Button } from 'eigen-sdk/official/ui'
  import { PillTabs } from 'eigen-sdk/official/ui'
  import { Input } from 'eigen-sdk/official/ui'
  import { Label } from 'eigen-sdk/official/ui'
  import { Textarea } from 'eigen-sdk/official/ui'
  import type { ShownError } from 'eigen-sdk/official/ui'
  import { m } from '../../../ui/m'
  import {
    NETWORK_CAPTION_LIMITS,
    SOCIAL_DOCUMENT_TYPES,
    SOCIAL_FORMATS,
    SOCIAL_IMAGE_TYPES,
    SOCIAL_MAX_IMAGES,
    SOCIAL_VIDEO_TYPES,
    SOCIAL_NETWORK_LABELS,
    SOCIAL_NETWORKS,
    SUBREDDIT_MAX,
    SOCIAL_STATUSES,
    socialFormat,
    type SocialCaptions,
    type SocialFormatId,
    type SocialGraphic,
    type SocialNetwork,
    type SocialPost,
    type SocialPostStatus,
  } from '../../../social/types'
  import { brandShownError } from '../brand-errors'
  import { mediaUrl, type CaptionSuggestions, type SocialApi } from './social-api'
  import { fileStem, renderGraphicPng, saveBlob } from './social-export'
  import SocialGraphicView from './social-graphic.svelte'
  import SocialMediaViewer from './social-media-viewer.svelte'

  /**
   * One social post, editable: its media (the branded graphic drawn in the
   * active style, or the uploaded files), downloads, title, networks, status,
   * planned day and one caption per network — with "Suggest captions" asking
   * the brand voice for three variants per network to pick from. The parent
   * keys this on the post, so the fields start from the post once.
   */
  type Style = {
    name: string
    cssVars: Record<string, string>
    darkCssVars: Record<string, string> | null
  }

  let {
    post,
    style,
    activeLocales,
    api,
    onSaved,
    onDeleted,
    onDesign,
    pdfPages,
  }: {
    post: SocialPost
    style: Style | null
    activeLocales: string[]
    api: SocialApi
    onSaved: (post: SocialPost) => void
    onDeleted: (postId: string) => void
    /** Changes the design of a post made from the design system. */
    onDesign?: () => void
    /** Draws a PDF post's pages as slides (the library passes pdf.js; tests a fake). */
    pdfPages: PdfPages
  } = $props()

  // svelte-ignore state_referenced_locally
  let title = $state(post.title)
  // svelte-ignore state_referenced_locally
  let networks = $state<SocialNetwork[]>([...post.networks])
  // svelte-ignore state_referenced_locally
  let captions = $state<SocialCaptions>({ ...post.captions })
  // svelte-ignore state_referenced_locally
  let status = $state<SocialPostStatus>(post.status)
  // svelte-ignore state_referenced_locally
  let plannedFor = $state(post.plannedFor ?? '')
  // svelte-ignore state_referenced_locally
  let subreddit = $state(post.subreddit ?? '')
  // svelte-ignore state_referenced_locally
  let format = $state<SocialFormatId>(post.format ?? 'square')
  // svelte-ignore state_referenced_locally
  let graphic = $state<SocialGraphic>(
    post.graphic ? { ...post.graphic } : { headline: '', body: '', cta: '', mode: 'light' },
  )

  let saving = $state(false)
  let saved = $state(false)
  let error = $state<ShownError | null>(null)
  let brief = $state('')
  // svelte-ignore state_referenced_locally
  let locale = $state(activeLocales[0] ?? '')
  let suggesting = $state(false)
  let suggestions = $state<CaptionSuggestions | null>(null)
  let suggestError = $state<ShownError | null>(null)
  let copied = $state<SocialNetwork | null>(null)
  let confirmDelete = $state(false)
  let graphicRoot = $state<HTMLElement | null>(null)

  const isGraphic = $derived(post.source === 'graphic')
  const isVideo = $derived(post.media.some((f) => f.mime.startsWith('video/')))
  const isPdf = $derived(post.media.some((f) => f.mime === 'application/pdf'))
  /** More files fit only on an image post below the carousel limit (a video or PDF post is one file: replace it). */
  const canAdd = $derived(!isVideo && !isPdf && post.media.length < SOCIAL_MAX_IMAGES)
  /** Replacing (or adding to an empty post) takes any allowed type: an image, a video or a PDF (LinkedIn document post). */
  const accept = [...SOCIAL_IMAGE_TYPES, ...SOCIAL_VIDEO_TYPES, ...SOCIAL_DOCUMENT_TYPES, '.pdf'].join(',')
  /** Adding next to images takes more images; a post without files takes any type, a PDF too. */
  const addAccept = $derived(post.media.length === 0 ? accept : SOCIAL_IMAGE_TYPES.join(','))

  // Editing an uploaded post's files afterwards (owner wish 61a2ab4a): each change saves at once
  // through brand.social_media_* and hands the updated post up; the text fields stay as typed.
  let mediaBusy = $state(false)
  let mediaError = $state<ShownError | null>(null)
  let addInput = $state<HTMLInputElement | null>(null)
  let replaceInput = $state<HTMLInputElement | null>(null)
  let replacing = $state<string | null>(null)

  async function changeMedia(run: () => Promise<SocialPost>) {
    mediaBusy = true
    mediaError = null
    try {
      onSaved(await run())
    } catch (err) {
      mediaError = brandShownError(err)
    } finally {
      mediaBusy = false
    }
  }

  function addPicked(e: Event & { currentTarget: HTMLInputElement }) {
    const files = [...(e.currentTarget.files ?? [])]
    e.currentTarget.value = ''
    if (files.length) void changeMedia(() => api.addMedia(post.id, files))
  }

  function startReplace(mediaId: string) {
    replacing = mediaId
    replaceInput?.click()
  }

  function replacePicked(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0]
    e.currentTarget.value = ''
    const mediaId = replacing
    replacing = null
    if (file && mediaId) void changeMedia(() => api.replaceMedia(post.id, mediaId, file))
  }

  function move(index: number, by: -1 | 1) {
    const ids = post.media.map((f) => f.id)
    const [id] = ids.splice(index, 1)
    ids.splice(index + by, 0, id)
    void changeMedia(() => api.reorderMedia(post.id, ids))
  }

  /** A graphic format's name in the current locale (SOCIAL_FORMATS' labels stay the tools' English). */
  const FORMAT_LABEL: Record<SocialFormatId, () => string> = {
    square: m.brand_social_format_square,
    portrait: m.brand_social_format_portrait,
    story: m.brand_social_format_story,
    landscape: m.brand_social_format_landscape,
  }

  /** A status's name in the current locale (SOCIAL_STATUS_LABELS stays the tools' English). */
  const statusLabel = (s: SocialPostStatus): string =>
    s === 'draft' ? m.brand_social_status_draft() : s === 'ready' ? m.brand_social_status_ready() : m.brand_social_status_posted()

  function toggleNetwork(n: SocialNetwork) {
    networks = networks.includes(n)
      ? networks.filter((x) => x !== n)
      : SOCIAL_NETWORKS.filter((x) => x === n || networks.includes(x))
    saved = false
  }

  function setCaption(n: SocialNetwork, text: string) {
    captions = { ...captions, [n]: text }
    saved = false
  }

  async function save() {
    saving = true
    error = null
    try {
      const kept: SocialCaptions = {}
      for (const n of networks) {
        const c = captions[n]?.trim()
        if (c) kept[n] = c
      }
      const updated = await api.update(post.id, {
        title,
        networks,
        captions: kept,
        status,
        plannedFor: plannedFor || null,
        subreddit: networks.includes('reddit') && subreddit.trim() ? subreddit.trim() : null,
        ...(isGraphic ? { format, graphic } : {}),
      })
      saved = true
      onSaved(updated)
    } catch (err) {
      error = brandShownError(err)
    } finally {
      saving = false
    }
  }

  async function suggest() {
    suggesting = true
    suggestError = null
    suggestions = null
    try {
      suggestions = await api.suggestCaptions(post.id, {
        networks: post.networks.filter((n) => networks.includes(n)),
        ...(activeLocales.length > 1 && locale ? { locale } : {}),
        ...(brief.trim() ? { brief: brief.trim() } : {}),
      })
    } catch (err) {
      suggestError = brandShownError(err)
    } finally {
      suggesting = false
    }
  }

  async function copy(n: SocialNetwork) {
    await navigator.clipboard.writeText(captions[n] ?? '')
    copied = n
    setTimeout(() => {
      if (copied === n) copied = null
    }, 1500)
  }

  /** This post's own link (Brand › Social with ?post=<id>), to send to a coworker; brand.social_post_get gives the same href. */
  let linkCopied = $state(false)
  async function copyLink() {
    const url = new URL(window.location.href)
    url.search = ''
    url.hash = ''
    url.searchParams.set('post', post.id)
    await navigator.clipboard.writeText(url.toString())
    linkCopied = true
    setTimeout(() => (linkCopied = false), 1500)
  }

  async function downloadGraphic() {
    error = null
    try {
      if (!graphicRoot) throw new Error(m.brand_social_graphic_not_on_page())
      const f = socialFormat(format)
      saveBlob(
        await renderGraphicPng(graphicRoot, f),
        `${fileStem(title)}-${f.width}x${f.height}.png`,
      )
    } catch (err) {
      error = brandShownError(err)
    }
  }

  async function remove() {
    error = null
    try {
      await api.remove(post.id)
      onDeleted(post.id)
    } catch (err) {
      error = brandShownError(err)
    }
  }
</script>

<section class="flex flex-col gap-6" data-testid="social-editor" aria-label={m.brand_social_post_label({ title: post.title })}>
  <div class="flex flex-col gap-3">
    {#if isGraphic}
      {#if style}
        <div
          class={format === 'story'
            ? 'mx-auto w-full max-w-64'
            : format === 'portrait'
              ? 'mx-auto w-full max-w-80'
              : 'w-full'}
        >
          <SocialGraphicView
            setName={style.name}
            cssVars={style.cssVars}
            darkCssVars={style.darkCssVars}
            {format}
            {graphic}
            bind:root={graphicRoot}
          />
        </div>
        <Button variant="outline" class="w-fit" onclick={downloadGraphic}>
          {m.brand_social_download_png({ width: socialFormat(format).width, height: socialFormat(format).height })}
        </Button>
      {:else}
        <p
          class="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground"
        >
          {m.brand_social_graphic_needs_style_before()} <a
            class="underline"
            href={resolve('/brand/style' as '/brand')}>{m.brand_social_choose_style()}</a
          > {m.brand_social_to_see_it()}
        </p>
      {/if}
    {:else if post.media.length === 0}
      <p
        class="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground"
        data-testid="social-no-media"
      >
        {m.brand_social_no_media()}
      </p>
    {:else if isVideo}
      <!-- The person’s own uploaded clip: its text is the post caption. -->
      <!-- svelte-ignore a11y_media_has_caption -->
      <video
        class="w-full rounded-lg border border-border"
        src={mediaUrl(post.media[0].id)}
        controls
        preload="metadata"
      ></video>
    {:else}
      <!-- Drawn anew, a post has other pictures: the viewer starts over. -->
      {#key post.media.map((f) => f.id).join()}
        <SocialMediaViewer media={post.media} title={post.title} {pdfPages} />
      {/key}
    {/if}
    {#if isVideo}
      <Button
        class="w-fit"
        variant="outline"
        href={mediaUrl(post.media[0].id, true)}
        download={post.media[0].name}>{m.brand_social_download_file({ name: post.media[0].name })}</Button
      >
    {/if}
  </div>

  {#if post.design}
    <!-- Made from the design system: its texts are changed there and it is drawn anew, never file by file. -->
    <div class="flex flex-col items-start gap-3 rounded-xl bg-muted p-4" data-testid="social-design">
      <Text as="p">{post.design.problems.length > 0 ? m.brand_social_design_problems() : post.design.wordsChecked ? m.brand_social_design_ok() : m.brand_social_design_look_ok()}</Text>
      {#if post.design.problems.length > 0}
        <ul class="flex flex-col gap-1">
          {#each post.design.problems as problem, i (i)}
            <li><Text as="p" size="small">{post.design.slides.length > 1 ? `${problem.slide}: ` : ''}{problem.text}</Text></li>
          {/each}
        </ul>
      {/if}
      {#if !post.design.wordsChecked}<Text as="p" size="small" tone="muted">{m.brand_social_design_words_unchecked()}</Text>{/if}
      {#if onDesign}<Button variant="outline" onclick={onDesign}>{m.brand_social_design_change()}</Button>{/if}
    </div>
  {:else if !isGraphic}
    <div class="flex flex-col gap-2" data-testid="social-files">
      <span class="text-sm font-medium" id="social-files-label">{m.brand_social_files()}</span>
      <ul class="flex flex-col gap-2" aria-labelledby="social-files-label">
        {#each post.media as file, i (file.id)}
          <li
            class="flex items-center gap-3 rounded-md border border-border p-2"
            aria-label={m.brand_social_file_label({ position: i + 1, name: file.name })}
          >
            <div class="size-12 shrink-0 overflow-hidden rounded bg-muted">
              {#if file.mime.startsWith('image/')}
                <img class="size-full object-cover" src={mediaUrl(file.id)} alt="" />
              {:else if file.mime.startsWith('video/')}
                <!-- The same first-frame poster as the library (#t=0.1, metadata only). -->
                <video
                  class="pointer-events-none size-full object-cover"
                  src="{mediaUrl(file.id)}#t=0.1"
                  preload="metadata"
                  muted
                  playsinline
                ></video>
              {:else}
                <span class="flex size-full items-center justify-center text-xs text-muted-foreground">{m.brand_social_pdf()}</span>
              {/if}
            </div>
            <span class="min-w-0 flex-1 truncate text-sm">{file.name}</span>
            {#if post.media.length > 1}
              <Button variant="ghost" disabled={mediaBusy || i === 0} onclick={() => move(i, -1)}
                >{m.brand_social_file_earlier()}</Button
              >
              <Button
                variant="ghost"
                disabled={mediaBusy || i === post.media.length - 1}
                onclick={() => move(i, 1)}>{m.brand_social_file_later()}</Button
              >
            {/if}
            <Button variant="outline" disabled={mediaBusy} onclick={() => startReplace(file.id)}
              >{m.brand_social_file_replace()}</Button
            >
            <!-- Every file can go, the last one too: the post stays without an image (owner wish f841cf30). -->
            <Button
              variant="ghost"
              disabled={mediaBusy}
              onclick={() => changeMedia(() => api.removeMedia(post.id, file.id))}>{m.brand_social_file_remove()}</Button
            >
          </li>
        {/each}
      </ul>
      <div class="flex items-center gap-3">
        {#if canAdd}
          <Button variant="outline" class="w-fit" disabled={mediaBusy} onclick={() => addInput?.click()}
            >{m.brand_social_files_add()}</Button
          >
        {/if}
        {#if mediaBusy}<span class="text-sm text-muted-foreground" role="status">{m.brand_social_file_working()}</span>{/if}
      </div>
      <input
        bind:this={addInput}
        class="hidden"
        type="file"
        multiple
        accept={addAccept}
        data-testid="social-files-add-input"
        onchange={addPicked}
      />
      <input
        bind:this={replaceInput}
        class="hidden"
        type="file"
        {accept}
        data-testid="social-files-replace-input"
        onchange={replacePicked}
      />
      {#if mediaError}
        <ErrorNotice
          error={mediaError.error}
          agent={mediaError.agent}
          attempted="Changing the files of a social post (Brand › Social)"
        />
      {/if}
    </div>
  {/if}

  <div class="flex flex-col gap-1.5">
    <Label for="social-title">{m.brand_social_title()}</Label>
    <Input id="social-title" bind:value={title} oninput={() => (saved = false)} />
  </div>

  {#if isGraphic}
    <fieldset class="flex flex-col gap-3">
      <legend class="mb-2 text-sm font-medium">{m.brand_social_graphic()}</legend>
      <PillTabs
        role="group"
        label={m.brand_social_format()}
        tabs={SOCIAL_FORMATS.map((f) => ({ id: f.id, label: `${FORMAT_LABEL[f.id]()} · ${f.ratio}` }))}
        current={format}
        onselect={(id) => ((format = id), (saved = false))}
      />
      <div class="flex flex-col gap-1.5">
        <Label for="social-headline">{m.brand_material_headline()}</Label>
        <Input id="social-headline" bind:value={graphic.headline} oninput={() => (saved = false)} />
      </div>
      <div class="flex flex-col gap-1.5">
        <Label for="social-body">{m.brand_material_text()}</Label>
        <Textarea
          id="social-body"
          rows={2}
          bind:value={graphic.body}
          oninput={() => (saved = false)}
        />
      </div>
      <div class="flex flex-col gap-1.5">
        <Label for="social-cta">{m.brand_material_button()}</Label>
        <Input id="social-cta" bind:value={graphic.cta} oninput={() => (saved = false)} />
      </div>
      <PillTabs
        role="group"
        label={m.brand_social_graphic_theme()}
        tabs={[
          { id: 'light', label: m.brand_material_light() },
          { id: 'dark', label: m.brand_material_dark() },
        ]}
        current={graphic.mode}
        onselect={(md) => ((graphic.mode = md), (saved = false))}
      />
    </fieldset>
  {/if}

  <div class="flex flex-col gap-2">
    <span class="text-sm font-medium" id="social-networks-label">{m.brand_social_networks()}</span>
    <div class="flex flex-wrap gap-2" role="group" aria-labelledby="social-networks-label">
      {#each SOCIAL_NETWORKS as n (n)}
        <Button
          variant={networks.includes(n) ? 'secondary' : 'ghost'}
          aria-pressed={networks.includes(n)}
          onclick={() => toggleNetwork(n)}
        >
          {SOCIAL_NETWORK_LABELS[n]}
        </Button>
      {/each}
    </div>
  </div>

  <div class="flex flex-wrap items-end gap-4">
    <div class="flex flex-col gap-2">
      <span class="text-sm font-medium" id="social-status-label">{m.brand_social_status()}</span>
      <PillTabs
        role="group"
        label={m.brand_social_status()}
        tabs={SOCIAL_STATUSES.map((s) => ({ id: s, label: statusLabel(s) }))}
        current={status}
        onselect={(s) => ((status = s), (saved = false))}
      />
    </div>
    <div class="flex flex-col gap-1.5">
      <Label for="social-planned">{m.brand_social_date()}</Label>
      <Input
        id="social-planned"
        type="date"
        class="w-44"
        bind:value={plannedFor}
        oninput={() => (saved = false)}
      />
    </div>
    {#if networks.includes('reddit')}
      <div class="flex flex-col gap-1.5">
        <Label for="social-subreddit">{m.brand_social_subreddit()}</Label>
        <Input
          id="social-subreddit"
          class="w-52"
          placeholder={m.brand_social_subreddit_placeholder()}
          maxlength={SUBREDDIT_MAX + 2}
          bind:value={subreddit}
          oninput={() => (saved = false)}
        />
      </div>
    {/if}
  </div>

  <div class="flex flex-col gap-4">
    <Heading level={3}>{m.brand_social_captions()}</Heading>
    {#if networks.length === 0}
      <Text as="p" tone="muted">{m.brand_social_pick_network()}</Text>
    {/if}
    {#each networks as n (n)}
      <div class="flex flex-col gap-1.5">
        <div class="flex items-center justify-between gap-2">
          <Label for="caption-{n}">{SOCIAL_NETWORK_LABELS[n]}</Label>
          <span class="flex items-center gap-2">
            <span class="text-xs text-muted-foreground tabular-nums"
              >{(captions[n] ?? '').length} / {NETWORK_CAPTION_LIMITS[n]}</span
            >
            <Button variant="ghost" onclick={() => copy(n)} disabled={!captions[n]}>
              {copied === n ? m.brand_social_copied() : m.brand_social_copy()}
            </Button>
          </span>
        </div>
        <Textarea
          id="caption-{n}"
          rows={4}
          maxlength={NETWORK_CAPTION_LIMITS[n]}
          value={captions[n] ?? ''}
          oninput={(e) => setCaption(n, e.currentTarget.value)}
        />
      </div>
    {/each}

    {#if post.networks.some((n) => networks.includes(n))}
      <div class="flex flex-col gap-3 rounded-lg border border-border p-4">
        <div class="flex flex-col gap-1.5">
          <Label for="social-brief"
            >{m.brand_social_brief_label()} <span class="font-normal text-muted-foreground"
              >{m.brand_social_optional()}</span
            ></Label
          >
          <Input
            id="social-brief"
            bind:value={brief}
            placeholder={m.brand_social_brief_placeholder()}
          />
        </div>
        {#if activeLocales.length > 1}
          <div class="flex flex-col gap-1.5">
            <Label for="social-locale">{m.brand_social_language()}</Label>
            <NativeSelect
              id="social-locale"
              bind:value={locale}
            >
              {#each activeLocales as l (l)}<option value={l}>{l}</option>{/each}
            </NativeSelect>
          </div>
        {/if}
        <Button variant="outline" class="w-fit" onclick={suggest} disabled={suggesting}>
          {suggesting ? m.brand_social_suggesting() : m.brand_social_suggest_captions()}
        </Button>
        {#if suggestError}
          <ErrorNotice
            error={suggestError.error}
            agent={suggestError.agent}
            attempted="Suggesting captions for a social post (Brand › Social)"
          />
        {/if}
        {#if suggestions}
          {#if !suggestions.voice}
            <p class="text-xs text-muted-foreground">
              {m.brand_social_no_voice()}
            </p>
          {/if}
          <div class="flex flex-col gap-4" data-testid="caption-suggestions">
            {#each Object.entries(suggestions.captions) as [network, variants] (network)}
              <div class="flex flex-col gap-2">
                <span class="text-xs font-medium tracking-wide text-muted-foreground uppercase"
                  >{SOCIAL_NETWORK_LABELS[network as SocialNetwork]}</span
                >
                <ul class="flex flex-col gap-2">
                  {#each variants ?? [] as text, i (i)}
                    <li class="flex items-start justify-between gap-3 rounded-md bg-muted/50 p-3">
                      <p class="text-sm whitespace-pre-line">{text}</p>
                      <Button
                        variant="ghost"
                        onclick={() => setCaption(network as SocialNetwork, text)}>{m.brand_social_use()}</Button
                      >
                    </li>
                  {/each}
                </ul>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {:else if networks.length > 0}
      <p class="text-xs text-muted-foreground">
        {m.brand_social_save_first()}
      </p>
    {/if}
  </div>

  {#if error}
    <ErrorNotice
      error={error.error}
      agent={error.agent}
      attempted="Saving, exporting or deleting a social post (Brand › Social)"
    />
  {/if}

  <div class="flex flex-wrap items-center gap-3 border-t border-border pt-4">
    <Button onclick={save} disabled={saving || networks.length === 0 || !title.trim()}
      >{saving ? m.brand_social_saving() : m.brand_social_save()}</Button
    >
    {#if saved}<span class="text-sm text-muted-foreground" role="status">{m.brand_social_saved()}</span>{/if}
    <Button variant="outline" onclick={copyLink} data-testid="social-copy-link"
      >{linkCopied ? m.brand_social_link_copied() : m.brand_social_copy_link()}</Button
    >
    <span class="flex-1"></span>
    {#if confirmDelete}
      <span class="text-sm text-muted-foreground"
        >{post.media.length ? m.brand_social_delete_confirm_files() : m.brand_social_delete_confirm()}</span
      >
      <Button variant="destructive" onclick={remove}>{m.brand_social_delete()}</Button>
      <Button variant="ghost" onclick={() => (confirmDelete = false)}>{m.brand_social_keep()}</Button>
    {:else}
      <Button variant="ghost" onclick={() => (confirmDelete = true)}>{m.brand_social_delete_ellipsis()}</Button>
    {/if}
  </div>
</section>
