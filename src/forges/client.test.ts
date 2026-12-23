import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import * as z from 'zod'
import { homepage, version } from '../../package.json'
import { USER_AGENT, createForgeClient, readJson } from './client'
import { ForgeError } from './types'

const fetchSpy = spyOn(globalThis, 'fetch')

afterEach(() => {
  fetchSpy.mockReset()
})

const client = createForgeClient({
  displayName: 'Example',
  apiBase: 'https://forge.example.com/api/v1',
  headers: { Authorization: 'token secret', Accept: 'application/json' },
  toError: (res, path) =>
    Promise.resolve(
      new ForgeError('not-found', res.status, `mapped error for ${path}`),
    ),
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json;charset=utf-8' },
  })
}

function requestInit(call: number): RequestInit {
  return fetchSpy.mock.calls[call]?.[1] ?? {}
}

function requestHeaders(call: number): Headers {
  return new Headers(requestInit(call).headers)
}

async function catchForgeError(promise: Promise<unknown>): Promise<ForgeError> {
  const err = await promise.catch((e: unknown) => e)
  expect(err).toBeInstanceOf(ForgeError)
  return err as ForgeError
}

describe('createForgeClient - request', () => {
  test('requests the path below the API base', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse([]))

    await client('/repos/owner/repo/releases?limit=10')

    expect(fetchSpy.mock.calls[0]?.[0]).toBe(
      'https://forge.example.com/api/v1/repos/owner/repo/releases?limit=10',
    )
  })

  test('sends the forge headers, the extra headers and a timeout signal', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse([]))
    const signal = new AbortController().signal
    const timeoutSpy = spyOn(AbortSignal, 'timeout').mockReturnValueOnce(signal)

    await client('/repos/owner/repo', { 'If-None-Match': 'W/"abc"' })

    expect(requestHeaders(0).toJSON()).toEqual({
      authorization: 'token secret',
      accept: 'application/json',
      'if-none-match': 'W/"abc"',
      'user-agent': USER_AGENT,
    })
    expect(timeoutSpy).toHaveBeenCalledWith(30_000)
    expect(requestInit(0).signal).toBe(signal)
    timeoutSpy.mockRestore()
  })

  test('identifies the bot with its version and repository, not as a browser', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse([]))

    // A caller must not be able to replace the User-Agent.
    await client('/repos/owner/repo', { 'User-Agent': 'Mozilla/5.0' })

    expect(requestHeaders(0).get('User-Agent')).toBe(
      `release-monitor/${version} (+${homepage})`,
    )
    expect(homepage).toBe('https://github.com/aboutbits/release-monitor')
  })

  test('keeps its User-Agent when a caller sends the header in lowercase', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse([]))

    await client('/repos/owner/repo', { 'user-agent': 'Mozilla/5.0' })

    expect(requestHeaders(0).get('User-Agent')).toBe(USER_AGENT)
  })

  test('replaces a User-Agent of a caller that is not a valid header value', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse([]))

    await client('/repos/owner/repo', { 'User-Agent': 'broken\nvalue' })

    expect(requestHeaders(0).get('User-Agent')).toBe(USER_AGENT)
  })
})

describe('createForgeClient - response', () => {
  test('returns a JSON response', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse([{ id: 1 }]))

    const res = await client('/repos/owner/repo/releases')

    expect(await res.json()).toEqual([{ id: 1 }])
  })

  test('accepts JSON media types with a suffix', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('{}', {
        headers: { 'content-type': 'application/vnd.github+json' },
      }),
    )

    const res = await client('/repos/owner/repo')

    expect(res.status).toBe(200)
  })

  test('returns 304 and 204 responses, which have no body', async () => {
    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 304 }))
    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 204 }))

    expect((await client('/a')).status).toBe(304)
    expect((await client('/b')).status).toBe(204)
  })

  test('throws the error of the forge for an error response', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse({ message: 'gone' }, 404))

    const err = await catchForgeError(client('/repos/owner/missing'))

    expect(err.kind).toBe('not-found')
    expect(err.status).toBe(404)
    expect(err.message).toBe('mapped error for /repos/owner/missing')
  })

  test('throws unexpected-response for a bot protection page with status 200', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(
        '<!doctype html><html><head><title>Making sure you&#39;re not a bot!</title></head></html>',
        {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        },
      ),
    )

    const err = await catchForgeError(client('/repos/owner/repo/releases'))

    expect(err.kind).toBe('unexpected-response')
    expect(err.status).toBe(200)
    expect(err.message).toBe(
      'Example API returned a response that is not JSON for /repos/owner/repo/releases',
    )
  })

  test('throws unexpected-response when a 200 response has no content type', async () => {
    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 200 }))

    const err = await catchForgeError(client('/repos/owner/repo'))

    expect(err.kind).toBe('unexpected-response')
  })
})

describe('createForgeClient - failures without a response', () => {
  test('throws a ForgeError when the request times out', async () => {
    fetchSpy.mockRejectedValueOnce(
      new DOMException('The operation timed out.', 'TimeoutError'),
    )

    const err = await catchForgeError(client('/repos/owner/repo'))

    expect(err.kind).toBe('timeout')
    expect(err.message).toBe(
      'Example API request timed out after 30 s for /repos/owner/repo',
    )
  })

  test('passes other network errors on unchanged', async () => {
    const networkError = new TypeError('fetch failed')
    fetchSpy.mockRejectedValueOnce(networkError)

    const err: unknown = await client('/repos/owner/repo').catch(
      (e: unknown) => e,
    )

    expect(err).toBe(networkError)
  })
})

describe('readJson', () => {
  const schema = z.array(z.object({ id: z.number(), tag_name: z.string() }))
  const context = { displayName: 'Example', path: '/repos/owner/repo/releases' }

  test('returns the body in the shape of the schema, without other fields', async () => {
    const res = jsonResponse([{ id: 1, tag_name: 'v1', extra: true }])

    expect(await readJson(res, schema, context)).toEqual([
      { id: 1, tag_name: 'v1' },
    ])
  })

  test('throws unexpected-response and names the field when the shape differs', async () => {
    const res = jsonResponse([{ id: '1', tag_name: 'v1' }])

    const err = await catchForgeError(readJson(res, schema, context))

    expect(err.kind).toBe('unexpected-response')
    expect(err.message).toStartWith(
      'Example API returned an unexpected response for /repos/owner/repo/releases: 0.id: ',
    )
  })

  test('throws unexpected-response when the body is not valid JSON', async () => {
    const res = new Response('<html>', {
      headers: { 'content-type': 'application/json' },
    })

    const err = await catchForgeError(readJson(res, schema, context))

    expect(err.message).toBe(
      'Example API returned an unexpected response for /repos/owner/repo/releases: the body is not valid JSON',
    )
  })
})
