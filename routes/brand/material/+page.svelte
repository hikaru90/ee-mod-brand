<script lang="ts">
  import { Empty, Heading, Text } from 'eigen-sdk/official/ui'
  import type { load } from './+page.server'
  import { page } from 'eigen-sdk/official/ui'
  import { Button } from 'eigen-sdk/official/ui'
  import type { PageProps } from 'eigen-sdk/official/ui/types'
  import { m } from '../../../ui/m'
  import PreviewFonts from '../../../ui/preview-fonts.svelte'
  import { docTitle } from 'eigen-sdk/official/ui'
  import MaterialWorkbench from './material-workbench.svelte'

  /**
   * Brand material (Contribute idea): reusable pieces drawn from the active
   * style — digital flyer, banners, trade-show posters and merch.
   */
  let { data }: { data: PageProps<typeof load>['data'] } = $props()
</script>

<svelte:head>
  <title>{docTitle(m.brand_tab_material(), m.nav_company_brand())}</title>
</svelte:head>

<PreviewFonts css={data.fontCss} />

<div class="mt-8 flex w-full flex-col gap-6">
  <header class="flex flex-col gap-1">
    <Heading level={2}>{m.brand_material_heading()}</Heading>
    <Text as="p" tone="muted">{m.brand_material_intro()}</Text>
  </header>

  {#if !data.style}
    <Empty.Root class="border border-dashed" data-testid="material-empty">
      <Empty.Header>
        <Empty.Title>{m.brand_material_empty_title()}</Empty.Title>
        <Empty.Description>{m.brand_material_empty_body()}</Empty.Description>
      </Empty.Header>
      <Empty.Content>
        <Button href="/brand/style">{m.brand_material_choose_style()}</Button>
      </Empty.Content>
    </Empty.Root>
  {:else}
    <MaterialWorkbench style={data.style} logoUrl={page.data.shell?.companyLogo ?? null} />
  {/if}
</div>
