<script lang="ts">
  import { Button, Heading, Input, Label, Text } from 'eigen-sdk/official/ui'
  import { ErrorNotice } from 'eigen-sdk/official/ui'
  import type { ShownError } from 'eigen-sdk/official/ui'
  import { m } from '../../../ui/m'
  import { GUIDE_ACCEPT, GUIDE_LIMITS_TEXT } from '../../../extract/guide'

  /**
   * Where an extraction starts: capture the company's website, or upload the
   * brand guide it already has. Each option shows its own failure in plain
   * words — a server without a browser says so next to the URL field, and the
   * upload sits right beside it.
   */
  let {
    busy,
    captureError,
    uploadError,
    oncapture,
    onupload,
  }: {
    busy: boolean
    /** Why capturing the site failed (e.g. no browser on this server); null when it didn't. */
    captureError: ShownError | null
    /** Why the upload was refused (format, size); null when it wasn't. */
    uploadError: ShownError | null
    oncapture: (url: string) => void
    onupload: (file: File) => void
  } = $props()

  let url = $state('')
  let file = $state<File | null>(null)

  function chooseFile(event: Event & { currentTarget: HTMLInputElement }): void {
    file = event.currentTarget.files?.[0] ?? null
  }
</script>

<div class="grid gap-4 @lg:grid-cols-2">
  <section class="flex flex-col gap-2 rounded-xl border border-border p-4" data-testid="extract-from-url">
    <Heading level={3}>{m.brand_extract_from_website()}</Heading>
    <Label for="extract-url">{m.brand_extract_site_url()}</Label>
    <div class="flex flex-wrap items-center gap-2">
      <Input
        id="extract-url"
        class="min-w-48 flex-1"
        dictation={false}
        type="text"
        inputmode="url"
        autocapitalize="off"
        autocomplete="url"
        placeholder={m.brand_extract_url_placeholder()}
        bind:value={url}
      />
      <Button disabled={busy || url.trim().length === 0} onclick={() => oncapture(url.trim())}>
        {busy ? m.brand_extract_working() : m.brand_extract_capture_propose()}
      </Button>
    </div>
    {#if captureError}
      <ErrorNotice
        testid="capture-error"
        error={captureError.error}
        agent={captureError.agent}
        attempted="Capturing the company website to extract a brand style"
      />
    {/if}
  </section>

  <section class="flex flex-col gap-2 rounded-xl border border-border p-4" data-testid="extract-from-guide">
    <Heading level={3}>{m.brand_extract_from_guide()}</Heading>
    <Label for="extract-guide">{m.brand_extract_brand_guide()}</Label>
    <div class="flex flex-wrap items-center gap-2">
      <Input
        id="extract-guide"
        class="min-w-48 flex-1"
        type="file"
        accept={GUIDE_ACCEPT}
        onchange={chooseFile}
      />
      <Button
        disabled={busy || file === null}
        onclick={() => {
          if (file) onupload(file)
        }}
      >
        {busy ? m.brand_extract_working() : m.brand_extract_upload_propose()}
      </Button>
    </div>
    <Text as="p" size="small" tone="muted">{GUIDE_LIMITS_TEXT}</Text>
    {#if uploadError}
      <ErrorNotice
        testid="upload-error"
        error={uploadError.error}
        agent={uploadError.agent}
        attempted="Uploading a brand guide to extract a brand style"
      />
    {/if}
  </section>
</div>
