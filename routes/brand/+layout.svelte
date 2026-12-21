<script lang="ts">
  import type { Snippet } from 'svelte'
  import { page } from 'eigen-sdk/official/ui'
  import { CompanyHeader } from 'eigen-sdk/official/ui'
  import { PageFrame } from 'eigen-sdk/official/ui'
  import { PillTabs } from 'eigen-sdk/official/ui'
  import { m } from '../../ui/m'
  import { BRAND_TABS, currentAreaTab, openableTabs } from 'eigen-sdk/official/ui'

  /**
   * The Brand area, a Company section (Contribute 8a2ddc1d: company identity, out of
   * Settings): the Company header with "Brand" the current tab, and Brand's own
   * Style · Material · Social · Extract below it. The set editor is a full-pane
   * tool and renders without the frame.
   */
  let { children }: { children: Snippet } = $props()
  const current = $derived(currentAreaTab(BRAND_TABS, page.url.pathname))
  // Extract and the editor are for owners/admins (brand.extract): a member
  // is not offered a tab that answers 403.
  const tabs = $derived(page.data.shell ? openableTabs(BRAND_TABS, page.data.shell.capabilities) : [])
</script>

{#if current}
  <PageFrame>
    <CompanyHeader capabilities={page.data.shell?.capabilities ?? null} current="brand" />
    {#if tabs.length > 0}
      <PillTabs
        class="mt-5"
        {tabs}
        {current}
        label={m.brand_sections()}
        testId="brand-nav"
        tabTestId={(id) => `brand-tab-${id}`}
      />
    {/if}
    {@render children()}
  </PageFrame>
{:else}
  {@render children()}
{/if}
