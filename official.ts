// Brand as an official module (plan/phase-module-releases.md §10; on the SDK: plan/phase-module-repos.md):
// built by scripts/module-build into modules-dist/brand/<version>/ and loaded by the core's module host
// at boot. Its pages (/brand: the guideline, the style, extraction, the style editor,
// Social, Material) and endpoints (/api/brand) are routes/; they reach the module's context through
// context.ts, which tools(ctx) binds when the host loads the module. The corpus
// rides in the bundle. Its tables live in its own schema mod_brand (schema.ts; adopted from the company
// schema by the host); its approval gates and system seeding are on the manifest.
// The active visual set dresses what the company sends out: Material and Social here, emails in the core
// ($lib/server/brand-theme/active-visual-set). It never changes the app itself (owner, 2026-12-22): the app's look
// is the kernel's. A page here that previews the style loads its fonts itself (server/preview-fonts.ts).
// No member lifecycle hook: no brand table references "user" (the *_by columns are attributions), so
// nothing cascaded from a removed member before, and brand content stays with the company.
import { defineOfficialModule, type OfficialModuleContext } from 'eigen-sdk/official'
import { bindBrandContext } from './context'
import { brandManifest } from './manifest'
import { createBrandTools } from './tools'

export default defineOfficialModule({
  manifest: brandManifest,
  tools: (ctx: OfficialModuleContext) => {
    bindBrandContext(ctx)
    return createBrandTools()
  },
  // A film that was being finished when the server stopped says so instead of waiting for ever.
  start: async () => (await import('./server/film')).giveUpUnfinishedFilms(),
})
