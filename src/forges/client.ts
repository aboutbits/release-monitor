import { homepage, version } from '../../package.json'
import { ForgeError } from './types'
import type * as z from 'zod'

/**
 * Identifies the bot to the forge. Never use a browser-like value: bot
 * protection such as Anubis challenges those, also on API paths.
 */
export const USER_AGENT = `release-monitor/${version} (+${homepage})`

const REQUEST_TIMEOUT_MS = 30_000

/** Sends a GET request to a path of the forge's API. */
export type ForgeClient = (
  path: string,
  extraHeaders?: Record<string, string>,
) => Promise<Response>

export type ForgeClientOptions = {
  /** Name of the forge in error messages, e.g. "GitHub". */
  displayName: string
  /** Base URL of the API, without a trailing slash. */
  apiBase: string
  /** Headers for every request, e.g. authentication. */
  headers: Record<string, string>
  /** Maps an error response to a `ForgeError`. Each forge reports errors in its own way. */
  toError: (res: Response, path: string) => Promise<ForgeError>
}

function isJson(res: Response): boolean {
  const contentType = res.headers.get('content-type') ?? ''
  return /^application\/([\w.-]+\+)?json\b/i.test(contentType)
}

function isTimeout(err: unknown): boolean {
  return err instanceof Error && err.name === 'TimeoutError'
}

/**
 * Creates the HTTP client of one forge. It returns 2xx and 304 responses and
 * throws a `ForgeError` for all other responses, for a timeout before the
 * response arrives, and for a 2xx response that is not JSON. The 30 s limit
 * also covers reading the body: a body read past it rejects with a
 * `DOMException` named `TimeoutError`, not a `ForgeError`.
 */
export function createForgeClient(options: ForgeClientOptions): ForgeClient {
  const { displayName, apiBase, headers, toError } = options

  return async (path, extraHeaders = {}) => {
    let res: Response
    try {
      // Drop a caller's User-Agent in any spelling before `Headers` validates
      // the values, so that it can neither be sent nor fail the request.
      const requestHeaders = new Headers(
        Object.entries({ ...headers, ...extraHeaders }).filter(
          ([name]) => name.toLowerCase() !== 'user-agent',
        ),
      )
      requestHeaders.set('User-Agent', USER_AGENT)
      res = await fetch(`${apiBase}${path}`, {
        headers: requestHeaders,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    } catch (err) {
      if (isTimeout(err)) {
        throw new ForgeError(
          'timeout',
          0,
          `${displayName} API request timed out after ${REQUEST_TIMEOUT_MS / 1000} s for ${path}`,
        )
      }

      throw err
    }

    if (res.status === 304) {
      return res
    }

    if (!res.ok) {
      throw await toError(res, path)
    }

    // Bot protection in front of a forge answers with an HTML page and status
    // 200. Without this check, the caller fails later with a JSON parse error.
    if (res.status !== 204 && !isJson(res)) {
      throw new ForgeError(
        'unexpected-response',
        res.status,
        `${displayName} API returned a response that is not JSON for ${path}`,
      )
    }

    return res
  }
}

/**
 * Reads the JSON body of a response and checks its shape. Throws a
 * `ForgeError` of kind `unexpected-response` when the body is not JSON or does
 * not match `schema`, for example on a forge version with another API.
 */
export async function readJson<T extends z.ZodType>(
  res: Response,
  schema: T,
  context: { displayName: string; path: string },
): Promise<z.output<T>> {
  const { displayName, path } = context
  const fail = (reason: string) =>
    new ForgeError(
      'unexpected-response',
      res.status,
      `${displayName} API returned an unexpected response for ${path}: ${reason}`,
    )

  let body: unknown
  try {
    body = await res.json()
  } catch (err) {
    // A timeout while the body is read is not a problem of its shape.
    if (isTimeout(err)) {
      throw err
    }

    throw fail('the body is not valid JSON')
  }

  const result = schema.safeParse(body)
  if (!result.success) {
    const issue = result.error.issues[0]
    throw fail(
      issue ? `${issue.path.join('.')}: ${issue.message}` : 'invalid shape',
    )
  }

  return result.data
}
