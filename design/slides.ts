import { z } from 'zod'
import { designIdSchema } from './types'

/** The pictures of a designed post, as they are asked for and as a post keeps them. Client-safe. */
export const slideSchema = z.union([
  z.object({ layout: designIdSchema, slots: z.record(designIdSchema, z.string().max(600)).default({}) }).strict(),
  z
    .object({
      html: z
        .string()
        .min(1)
        .max(40_000)
        .refine((v) => !/<\s*(script|iframe|object|embed|link|meta|base)\b/i.test(v), 'no scripts, frames or linked files'),
    })
    .strict(),
])
