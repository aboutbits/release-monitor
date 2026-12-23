import { type ForgeClient, createForgeClient } from '@forges/client'
import {
  ForgeError,
  type ForgeErrorKind,
  type ForgeInstanceConfig,
} from '@forges/types'

function errorKind(res: Response, authenticated: boolean): ForgeErrorKind {
  if (res.status === 429) {
    return 'rate-limited'
  }

  if (res.status === 401 || res.status === 403) {
    return authenticated ? 'token-rejected' : 'auth-required'
  }

  return res.status === 404 ? 'not-found' : 'unknown'
}

async function readErrorMessage(res: Response): Promise<string | undefined> {
  try {
    const body = (await res.json()) as { message?: unknown }
    return typeof body.message === 'string' ? body.message : undefined
  } catch {
    return undefined
  }
}

/** Gitea and Forgejo serve the same API below `/api/v1`. */
export function createGiteaClient(config: ForgeInstanceConfig): ForgeClient {
  const { displayName, url, token } = config
  const authenticated = token !== undefined

  return createForgeClient({
    displayName,
    apiBase: `${url}/api/v1`,
    headers: {
      ...(authenticated ? { Authorization: `token ${token}` } : {}),
      Accept: 'application/json',
    },
    toError: async (res, path) => {
      const reason = await readErrorMessage(res)
      return new ForgeError(
        errorKind(res, authenticated),
        res.status,
        `${displayName} API error ${res.status} for ${path}${reason ? `: ${reason}` : ''}`,
        { forgeMessage: reason },
      )
    },
  })
}
