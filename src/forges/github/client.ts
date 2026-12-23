import { type ForgeClient, createForgeClient } from '@forges/client'
import {
  ForgeError,
  type ForgeErrorKind,
  type ForgeInstanceConfig,
} from '@forges/types'

/**
 * Returns the base URL of the REST API for the web URL of a GitHub instance:
 * github.com and GitHub Enterprise Cloud with data residency (`*.ghe.com`)
 * serve it on the `api.` host, GitHub Enterprise Server below `/api/v3`.
 */
export function githubApiBase(url: string): string {
  const { protocol, host } = new URL(url)
  if (host === 'github.com' || host.endsWith('.ghe.com')) {
    return `${protocol}//api.${host}`
  }

  return `${url}/api/v3`
}

function isRateLimited(res: Response): boolean {
  return (
    res.status === 429 ||
    (res.status === 403 &&
      (res.headers.get('x-ratelimit-remaining') === '0' ||
        res.headers.has('retry-after')))
  )
}

function errorKind(res: Response, authenticated: boolean): ForgeErrorKind {
  if (isRateLimited(res)) {
    return 'rate-limited'
  }

  if (res.status === 401 || res.status === 403) {
    return authenticated ? 'token-rejected' : 'auth-required'
  }

  return res.status === 404 ? 'not-found' : 'unknown'
}

/** GitHub has no machine-readable error codes here, so we only surface the message. */
async function readErrorMessage(res: Response): Promise<string | undefined> {
  try {
    const body = (await res.json()) as { message?: unknown }
    return typeof body.message === 'string' ? body.message : undefined
  } catch {
    return undefined
  }
}

export function createGithubClient(config: ForgeInstanceConfig): ForgeClient {
  const { displayName, url, token } = config
  const authenticated = token !== undefined

  function tokenPolicyHint(res: Response, path: string): string | undefined {
    const owner = /^\/repos\/([^/]+)\//.exec(path)?.[1]
    if (!authenticated || res.status !== 403 || isRateLimited(res) || !owner) {
      return undefined
    }

    return `If \`${owner}\` is an organization, also check its personal access token policy: ${url}/organizations/${owner}/settings/personal-access-tokens`
  }

  return createForgeClient({
    displayName,
    apiBase: githubApiBase(url),
    headers: {
      ...(authenticated ? { Authorization: `Bearer ${token}` } : {}),
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    toError: async (res, path) => {
      const reason = await readErrorMessage(res)
      return new ForgeError(
        errorKind(res, authenticated),
        res.status,
        `${displayName} API error ${res.status} for ${path}${reason ? `: ${reason}` : ''}`,
        { forgeMessage: reason, hint: tokenPolicyHint(res, path) },
      )
    },
  })
}
