import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { ForgeError } from '@forges/types'
import { createGithubClient, githubApiBase } from './client'

const LIFETIME_POLICY_MESSAGE =
  "The 'aboutbits' organization forbids access via a fine-grained personal access tokens if the token's lifetime is greater than 366 days. Please adjust your token's lifetime at the following URL: https://github.com/settings/personal-access-tokens/14948016"

function errorResponse(
  status: number,
  message: string,
  headers: Record<string, string> = {},
): Response {
  return new Response(
    JSON.stringify({
      message,
      documentation_url:
        'https://docs.github.com/rest/repos/repos#get-a-repository',
      status: String(status),
    }),
    { status, headers },
  )
}

const fetchSpy = spyOn(globalThis, 'fetch')

const githubFetch = createGithubClient({
  name: 'github',
  type: 'github',
  displayName: 'GitHub',
  url: 'https://github.com',
  token: 'github_pat_1',
})

afterEach(() => {
  fetchSpy.mockReset()
})

function requestHeaders(call: number): Headers {
  return new Headers(fetchSpy.mock.calls[call]?.[1]?.headers)
}

async function catchForgeError(promise: Promise<unknown>): Promise<ForgeError> {
  const err = await promise.catch((e: unknown) => e)
  expect(err).toBeInstanceOf(ForgeError)
  return err as ForgeError
}

describe('githubFetch - success', () => {
  test('returns 200 responses from the authenticated request', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('{}', {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      }),
    )

    const res = await githubFetch('/repos/owner/repo')

    expect(res.status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(
      'https://api.github.com/repos/owner/repo',
    )
    expect(requestHeaders(0).get('Authorization')).toBe('Bearer github_pat_1')
  })

  test('returns 304 responses without throwing', async () => {
    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 304 }))

    const res = await githubFetch('/repos/owner/repo/releases', {
      'If-None-Match': 'W/"abc"',
    })

    expect(res.status).toBe(304)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })
})

describe('githubFetch - token rejected', () => {
  for (const [status, message] of [
    [403, LIFETIME_POLICY_MESSAGE],
    [401, 'Bad credentials'],
  ] as const) {
    test(`${status}: throws token-rejected with GitHub's reason, without retrying`, async () => {
      fetchSpy.mockResolvedValueOnce(errorResponse(status, message))

      const err = await catchForgeError(
        githubFetch('/repos/aboutbits/release-monitor'),
      )

      expect(err.kind).toBe('token-rejected')
      expect(err.status).toBe(status)
      expect(err.forgeMessage).toBe(message)
      // Surfaced in poll job logs, which only print the error.
      expect(err.message).toContain(message)
      expect(fetchSpy).toHaveBeenCalledTimes(1)
    })
  }

  test('403 hints at the org token policy', async () => {
    fetchSpy.mockResolvedValueOnce(errorResponse(403, LIFETIME_POLICY_MESSAGE))

    const err = await catchForgeError(
      githubFetch('/repos/aboutbits/release-monitor/releases?per_page=10'),
    )

    expect(err.hint).toContain(
      'https://github.com/organizations/aboutbits/settings/personal-access-tokens',
    )
  })

  test('401 has no org policy hint', async () => {
    fetchSpy.mockResolvedValueOnce(errorResponse(401, 'Bad credentials'))

    const err = await catchForgeError(
      githubFetch('/repos/aboutbits/release-monitor'),
    )

    expect(err.hint).toBeUndefined()
  })

  test('tolerates a non-JSON error body', async () => {
    fetchSpy.mockResolvedValueOnce(new Response('<html>', { status: 403 }))

    const err = await catchForgeError(githubFetch('/repos/owner/repo'))

    expect(err.kind).toBe('token-rejected')
    expect(err.forgeMessage).toBeUndefined()
    expect(err.message).toBe('GitHub API error 403 for /repos/owner/repo')
  })
})

describe('githubFetch - other errors', () => {
  test('403 with exhausted rate limit is not retried', async () => {
    fetchSpy.mockResolvedValueOnce(
      errorResponse(403, 'API rate limit exceeded', {
        'x-ratelimit-remaining': '0',
      }),
    )

    const err = await catchForgeError(githubFetch('/repos/owner/repo'))

    expect(err.kind).toBe('rate-limited')
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  test('429 is rate-limited', async () => {
    fetchSpy.mockResolvedValueOnce(
      errorResponse(429, 'Too many requests', { 'retry-after': '60' }),
    )

    const err = await catchForgeError(githubFetch('/repos/owner/repo'))

    expect(err.kind).toBe('rate-limited')
  })

  test('404 with a working token is not-found and not retried', async () => {
    fetchSpy.mockResolvedValueOnce(errorResponse(404, 'Not Found'))

    const err = await catchForgeError(githubFetch('/repos/owner/missing'))

    expect(err.kind).toBe('not-found')
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  test('5xx is unknown', async () => {
    fetchSpy.mockResolvedValueOnce(errorResponse(502, 'Bad Gateway'))

    const err = await catchForgeError(githubFetch('/repos/owner/repo'))

    expect(err.kind).toBe('unknown')
    expect(err.status).toBe(502)
  })
})

describe('githubApiBase', () => {
  test('github.com serves the API on api.github.com', () => {
    expect(githubApiBase('https://github.com')).toBe('https://api.github.com')
  })

  test('GitHub Enterprise Server serves it below /api/v3', () => {
    expect(githubApiBase('https://github.acme.com')).toBe(
      'https://github.acme.com/api/v3',
    )
  })

  test('GitHub Enterprise Cloud with data residency serves it on the api host', () => {
    expect(githubApiBase('https://acme.ghe.com')).toBe(
      'https://api.acme.ghe.com',
    )
  })
})

describe('createGithubClient - another instance', () => {
  const enterprise = createGithubClient({
    name: 'acme',
    type: 'github',
    displayName: 'GitHub `acme`',
    url: 'https://github.acme.com',
    token: 'ghp_1',
  })

  test('requests the API of the instance', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('{}', { headers: { 'content-type': 'application/json' } }),
    )

    await enterprise('/repos/owner/repo')

    expect(fetchSpy.mock.calls[0]?.[0]).toBe(
      'https://github.acme.com/api/v3/repos/owner/repo',
    )
  })

  test('names the instance in errors and hints at its own token policy page', async () => {
    fetchSpy.mockResolvedValueOnce(errorResponse(403, 'Forbidden'))

    const err = await catchForgeError(enterprise('/repos/owner/repo'))

    expect(err.message).toBe(
      'GitHub `acme` API error 403 for /repos/owner/repo: Forbidden',
    )
    expect(err.hint).toContain(
      'https://github.acme.com/organizations/owner/settings/personal-access-tokens',
    )
  })
})

describe('createGithubClient - without a token', () => {
  const anonymous = createGithubClient({
    name: 'acme',
    type: 'github',
    displayName: 'GitHub `acme`',
    url: 'https://github.acme.com',
  })

  test('sends no Authorization header', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('{}', { headers: { 'content-type': 'application/json' } }),
    )

    await anonymous('/repos/owner/repo')

    expect(requestHeaders(0).has('Authorization')).toBe(false)
  })

  for (const status of [401, 403]) {
    test(`${status}: throws auth-required, without the token policy hint`, async () => {
      fetchSpy.mockResolvedValueOnce(errorResponse(status, 'Requires login'))

      const err = await catchForgeError(anonymous('/repos/owner/repo'))

      expect(err.kind).toBe('auth-required')
      expect(err.hint).toBeUndefined()
    })
  }

  test('403 with exhausted rate limit stays rate-limited', async () => {
    fetchSpy.mockResolvedValueOnce(
      errorResponse(403, 'API rate limit exceeded', {
        'x-ratelimit-remaining': '0',
      }),
    )

    const err = await catchForgeError(anonymous('/repos/owner/repo'))

    expect(err.kind).toBe('rate-limited')
  })
})
