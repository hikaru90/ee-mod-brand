import { randomUUID } from 'node:crypto'
import { error, json } from '@sveltejs/kit'
import { z } from 'zod'
import { pageHost, pageRefusal, toolErrorCode, type ReaderRequestEvent } from 'eigen-sdk/official'
import { DesignError } from '../../../design/types'
import { GuideError } from '../../../guide/types'
import { SocialPostError } from '../../../social/types'
import { forReader, tr } from '../../../server/say'

const GUIDE_STATUS: Record<GuideError['code'], number> = { invalid: 400, forbidden: 403, not_found: 404, unavailable: 503, upstream: 502 }
/** Brand's own refusals with a plain sentence (the guideline's, the design system's, the social posts'). */
const refusalStatus = (err: unknown): number | null => (err instanceof GuideError || err instanceof DesignError || err instanceof SocialPostError ? GUIDE_STATUS[err.code] : null)

/**
 * Route-side executor for the brand selection wizard tools (phase-2d M4).
 * Auth is enforced by the route (requireAdmin) before this runs; the tool
 * call goes through the kernel registry so permission, human-only guard,
 * audit event and vcs commit all apply — the same path MCP uses.
 */
export async function executeBrandTool(
  name: string,
  input: unknown,
  user: { id: string },
  roles: string[] = ['admin'],
): Promise<Response> {
  try {
    const result = await pageHost().run(name, input, {
      principal: { id: user.id, kind: 'human', roles },
      requestId: randomUUID(),
    })
    return json(result)
  } catch (err) {
    const ctx = {
      attempted: `Changing the brand from the brand pages (${name})`,
      tool: name,
      input,
    }
    if (err instanceof z.ZodError) {
      const issue = err.issues[0]
      const field = issue?.path.join('.')
      const sentence = field ? `${field}: ${issue.message}` : (issue?.message ?? 'Invalid input')
      return json(
        {
          message: sentence,
          ...pageRefusal(sentence, {
            ...ctx,
            cause: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
          }),
        },
        { status: 400 },
      )
    }
    const refused = refusalStatus(err)
    if (refused !== null) {
      const { message } = err as Error
      return json({ message, ...pageHost().errorReport(err, { ...ctx, plain: () => message }) }, { status: refused })
    }
    const problem = kernelProblemOf(err)
    if (problem) {
      // The problem JSON stays (type/title/status/detail); `error` + `agent` are the one error shape.
      return json(
        { ...problem, ...pageHost().errorReport(err, { ...ctx, plain: () => (err as Error).message }) },
        { status: problem.status },
      )
    }
    // Anything else is a real failure: still the one error shape, never a raw 500 page.
    console.error(`[brand] ${name} failed`, err)
    // Without `plain`, the report's sentence is the core's generic one (GENERIC_SENTENCE): `message` too.
    const report = pageHost().errorReport(err, {
      ...ctx,
      nextSteps: [`${name} failed with an error the brand tools do not map; \`agent.cause\` holds it. Find where it is thrown and either fix it or map it to a GuideError with a plain sentence.`],
    })
    return json({ message: report.error, ...report }, { status: 500 })
  }
}

/** A route that answers with bytes or takes a form: the same refusals as a tool's, in the reader's language. */
export async function brandJson(reader: ReaderRequestEvent, attempted: string, run: () => Promise<Response>): Promise<Response> {
  try {
    return await run()
  } catch (err) {
    if (err instanceof z.ZodError) {
      const issue = err.issues[0]
      const sentence = `${issue?.path.join('.') ?? ''}: ${issue?.message ?? 'Invalid input'}`
      return json({ message: sentence, ...pageRefusal(sentence, { attempted, cause: sentence }) }, { status: 400 })
    }
    const refused = refusalStatus(err)
    if (refused === null) throw err
    await forReader(reader, err)
    const { message } = err as Error
    return json({ message, ...pageHost().errorReport(err, { attempted, plain: () => message }) }, { status: refused })
  }
}

export async function parseJsonBody(reader: ReaderRequestEvent): Promise<unknown> {
  try {
    return await reader.request.json()
  } catch {
    error(400, await tr(reader, 'brand_body_not_json'))
  }
}

/** A brand tool as the signed-in person, with the roles they really have. */
export async function guideRoute(
  name: string,
  input: unknown,
  reader: { request: Request; locals: { user?: { id: string } | null } },
): Promise<Response> {
  const user = reader.locals.user
  if (!user) error(401, await tr(reader, 'brand_sign_in_first'))
  const member = await pageHost().member(user.id)
  if (!member) error(403, await tr(reader, 'brand_not_member'))
  return executeBrandTool(name, input, user, member.roles)
}

/** A problem JSON shape (RFC 9457) as a kernel refusal carries it. */
export type KernelProblem = { type: string; title: string; status: number; detail: string } & Record<string, unknown>

/**
 * The problem JSON of a kernel refusal (the host's KernelError, recognised by its name and code, the
 * SDK's way: its class is not shared with the module bundle); null for any other error.
 */
export function kernelProblemOf(err: unknown): KernelProblem | null {
  if (toolErrorCode(err) === null) return null
  const toProblemJson = (err as { toProblemJson?: unknown }).toProblemJson
  if (typeof toProblemJson !== 'function') return null
  return toProblemJson.call(err) as KernelProblem
}
