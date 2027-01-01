import type { OfficialModuleManifestFull } from 'eigen-sdk/official'

/**
 * Brand is a system module (C3): the company's look, always on. An official module since
 * plan/phase-module-releases.md §10: the loader seeds it from this manifest (`system`).
 */
export const BRAND_MODULE_ID = 'brand'

/** Tool names owned by the brand module (single source of truth for the manifest). */
export const BRAND_TOOL_NAMES = [
  'brand.set_create',
  'brand.set_update',
  'brand.set_activate',
  'brand.set_get',
  'brand.set_list',
  'brand.example_add',
  'brand.lexicon_add',
  'brand.criterion_add',
  'brand.token_add',
  'brand.glossary_add',
  'brand.extract_start',
  'brand.extract_read',
  'brand.extract_guide_start',
  'brand.extract_propose',
  'brand.extract_judge',
  'brand.extract_accept',
  'brand.extract_session_get',
  'brand.corpus_list',
  'brand.corpus_get',
  'brand.corpus_similar',
  'brand.selection_matches',
  'brand.visual_set_create',
  'brand.visual_set_activate',
  'brand.visual_set_get',
  'brand.visual_set_list',
  'brand.visual_set_update',
  'brand.style_adapt',
  'brand.style_use',
  'brand.social_post_list',
  'brand.social_post_get',
  'brand.social_post_create',
  'brand.social_post_update',
  'brand.social_post_upload',
  'brand.social_post_delete',
  'brand.social_media_add',
  'brand.social_media_replace',
  'brand.social_media_remove',
  'brand.social_media_reorder',
  'brand.social_caption_suggest',
  'brand.material_export',
  'brand.material_text_suggest',
  'brand.guide_get',
  'brand.guide_save',
  'brand.guide_review',
  'brand.guide_suggest',
  'brand.guide_decide',
  'brand.guide_reset',
  'brand.guide_picture_add',
  'brand.guide_picture_get',
  'brand.design_get',
  'brand.design_render',
  'brand.design_draft',
  'brand.design_save',
  'brand.design_asset_list',
  'brand.design_asset_get',
  'brand.design_asset_add',
  'brand.design_asset_remove',
  'brand.social_post_design',
  'brand.film_list',
  'brand.film_get',
  'brand.film_create',
  'brand.film_edit',
  'brand.film_restore',
  'brand.film_delete',
  'brand.film_look',
  'brand.film_render',
  'brand.film_brief',
  'brand.film_package',
  'brand.film_file_list',
  'brand.film_file_add',
  'brand.film_file_remove',
  'brand.sound_get',
  'brand.sound_save',
  'brand.persona_list',
  'brand.persona_create',
  'brand.persona_update',
  'brand.persona_delete',
  'brand.persona_draft',
] as const

/** Brand writes the approval policy gates (APPROVAL_REQUIRED_TOOLS): deleting a social post and its files, or a persona. */
export const BRAND_WRITE_TOOLS = ['brand.social_post_delete', 'brand.persona_delete'] as const

/**
 * The company's brand as executable context (phase-2c + phase-2d). Guideline
 * mutation is human-admin-only (G8/D5); the approval gates on brand.set_activate
 * and brand.visual_set_activate are the manifest's approvalGated. The extraction judge loop (phase-2d) is
 * human-admin-only too; staging is not publishing. The selection wizard
 * (phase-2d M4) is pure math over the static corpus; activation (M5/V9) is the
 * approval-gated go-live that applies the visual set globally.
 */
export const brandManifest: OfficialModuleManifestFull = {
  id: BRAND_MODULE_ID,
  name: 'Brand',
  version: '0.5.0',
  description:
    'The brand guideline (a process of five phases the company writes and decides step by step, checked by the decision model), the personas (invented people who stand for the customers, each line marked as heard first-hand, from a study or a guess), and the brand kernel: versioned guideline sets (voice exemplars, lexicon, criteria, visual tokens, glossary) with exemplar-first activation guards, the phase-2d design-system extraction judge loop (a website is measured and read into one design system; a brand guide upload -> propose -> judge -> stage), the phase-2d selection wizard (cluster grid -> centroid matches -> draft visual set), the design system (colours, text sizes, parts, layouts, rules: what posts, emails and print are made of, readable and usable by any connected assistant, every designed post drawn and checked on the server), the brand style of the company, used in Material, Social and emails and never on the app itself (visual_set_activate, approval-gated; style_use, an owner or admin click), the phase-2d visual editor (seed re-expansion + owner pins, draft-only), the films (moving sketches made from the design system’s layouts and mock-ups, counted in beats, every movement with its sound from the company’s sound kit, the same film every time, and the brief and files a video model makes the finished film from), and the Social post library (branded graphics or uploaded media, captions per network suggested in the brand voice; nothing is posted to the networks).',
  tools: [...BRAND_TOOL_NAMES],
  permissions: { roles: ['admin', 'agent'] },
  // Phase-2c (G8/D5): guideline-set activation is a strategic brand decision; phase-2d M5 (V9):
  // visual-set activation changes the style of everything the company sends out (never the app itself);
  // Social: an agent's delete of a post and its files, or of a persona. All wait on the approval mode.
  approvalGated: ['brand.set_activate', 'brand.visual_set_activate', ...BRAND_WRITE_TOOLS],
  system: true,
}
