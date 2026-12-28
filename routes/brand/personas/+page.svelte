<script lang="ts">
  import { docTitle } from 'eigen-sdk/official/ui'
  import type { PageProps } from 'eigen-sdk/official/ui/types'
  import { m } from '../../../ui/m'
  import type { load } from './+page.server'
  import PersonaLibrary from './persona-library.svelte'

  /** Brand › Personas (owner 2026-12-28): who the company's customers are, what they read, what their day is like. */
  let { data }: { data: PageProps<typeof load>['data'] } = $props()
</script>

<svelte:head>
  <title>{docTitle(m.brand_tab_personas(), m.nav_company_brand())}</title>
</svelte:head>

<PersonaLibrary personas={data.personas} canEdit={data.canEdit} selected={data.selected} />
