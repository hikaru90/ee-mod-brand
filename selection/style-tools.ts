import { z } from 'zod'
import { isDirectHuman, toolError, type ToolContext, type ToolDescriptor } from 'eigen-sdk/official'
import { said, saying } from '../said'
import type { BrandStore, BrandVisualSet } from '../store'

/**
 * The two clicks of Brand › Style (owner, 2026-12-22: Brand helps a company get a style and adapt it; it is
 * used in Material, Social and emails and never changes the app): adapt the current style as a draft, and use a
 * draft as the style. Like the guideline's own decisions, an owner's or admin's click on the page IS the human
 * decision (D11), so neither waits for an approval; agents are refused and keep the approval-gated
 * brand.visual_set_activate.
 */

/** setId: an earlier version to go back to (a retired style); without it, the style in use. */
const adaptInput = z.object({ setId: z.string().uuid().optional() })
const useInput = z.object({ setId: z.string().uuid() })

function requireHumanClick(ctx: ToolContext): void {
  if (!isDirectHuman(ctx.principal)) {
    throw saying(
      (text) => toolError('permission_denied', text),
      said('brand_human_only_visual', { principal: ctx.principal.id, kind: ctx.principal.kind }),
    )
  }
}

export function createBrandStyleTools(store: BrandStore): ToolDescriptor[] {
  const permission = { roles: ['admin'] }
  return [
    {
      name: 'brand.style_adapt',
      module: 'brand',
      summary:
        "Copy the company's current brand style with its design system into a new draft to change it (brand.visual_set_update, brand.design_save); the current style stays in use until the draft is used. setId copies an earlier version instead, to use it again. Owner's or admin's own click; agents are refused.",
      auditClass: 'mutate',
      activity: (_input: unknown, output?: BrandVisualSet) =>
        output ? `Started adapting the brand style “${output.name}”` : 'Started adapting the brand style',
      inputSchema: adaptInput,
      permission,
      handler: async (ctx, input) => {
        requireHumanClick(ctx)
        const { setId } = adaptInput.parse(input)
        const current = setId === undefined ? await store.findActiveVisualSet() : await store.getVisualSet(setId)
        if (!current) throw saying((text) => toolError('invalid_input', text), said('brand_style_none'))
        const draft = await store.createVisualSet({
          name: current.name,
          ...(current.sourceItemId === null ? {} : { sourceItemId: current.sourceItemId }),
          pickedItemIds: current.pickedItemIds,
          ...(current.pickerNodeId === null ? {} : { pickerNodeId: current.pickerNodeId }),
          cssVars: current.cssVars,
          ...(current.darkCssVars === null ? {} : { darkCssVars: current.darkCssVars }),
          seeds: current.seeds,
          design: current.design,
        })
        // A hand-set value stays hand-set in the copy: a later change of the basics keeps it.
        if (Object.keys(current.pins).length === 0) return draft
        return store.updateVisualSet({ setId: draft.id, pins: current.pins })
      },
    },
    {
      name: 'brand.style_use',
      module: 'brand',
      summary:
        "Use a draft as the company's brand style in Material, Social and emails (the app's own look never changes); the previous one is retired. Owner's or admin's own click; agents are refused and use brand.visual_set_activate.",
      auditClass: 'mutate',
      activity: (_input: unknown, output?: BrandVisualSet) =>
        output ? `Made “${output.name}” the company's brand style` : "Changed the company's brand style",
      inputSchema: useInput,
      permission,
      handler: async (ctx, input) => {
        requireHumanClick(ctx)
        return store.activateVisualSet(useInput.parse(input).setId)
      },
    },
  ]
}
