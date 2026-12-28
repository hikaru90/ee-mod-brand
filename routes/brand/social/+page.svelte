<script lang="ts">
  import { Heading, Text } from 'eigen-sdk/official/ui'
  import type { load } from './+page.server'
  import { page } from 'eigen-sdk/official/ui'
  import type { PageProps } from 'eigen-sdk/official/ui/types'
  import { m } from '../../../ui/m'
  import PreviewFonts from '../../../ui/preview-fonts.svelte'
  import { docTitle } from 'eigen-sdk/official/ui'
  import SocialLibrary from './social-library.svelte'

  /** Brand › Social (Contribute 6ff283ef): social posts collected in the company's style. */
  let { data }: { data: PageProps<typeof load>['data'] } = $props()
</script>

<svelte:head>
  <title>{docTitle(m.brand_tab_social(), m.nav_company_brand())}</title>
</svelte:head>

<PreviewFonts css={data.fontCss} />

<div class="mt-8 flex w-full flex-col gap-6">
  <header class="flex flex-col gap-1">
    <Heading level={2}>{m.brand_social_heading()}</Heading>
    <Text as="p" tone="muted">{m.brand_social_intro()}</Text>
  </header>
  <SocialLibrary
    posts={data.posts}
    style={data.style}
    activeLocales={data.activeLocales}
    assistantOn={page.data.shell?.assistant ?? false}
    selected={data.selected}
    design={data.design}
    layout={data.layout}
  />
</div>
