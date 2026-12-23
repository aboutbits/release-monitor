import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { ForgeError } from '@forges/types'
import { createGiteaClient } from './client'

const fetchSpy = spyOn(globalThis, 'fetch')

afterEach(() => {
  fetchSpy.mockReset()
})

const config = {
  name: 'example',
  type: 'forgejo',
  displayName: 'Forgejo `example`',
  url: 'https://forgejo.example.com',
}
const anonymous = createGiteaClient(config)
const withToken = createGiteaClient({ ...config, token: 'secret' })

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json;charset=utf-8' },
  })
}

function requestHeaders(call: number): Headers {
  return new Headers(fetchSpy.mock.calls[call]?.[1]?.headers)
}

async function catchForgeError(promise: Promise<unknown>): Promise<ForgeError> {
  const err = await promise.catch((e: unknown) => e)
  expect(err).toBeInstanceOf(ForgeError)
  return err as ForgeError
}

describe('createGiteaClient - request', () => {
  test('requests the API below /api/v1 of the instance', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse({}))

    await anonymous('/repos/owner/repo')

    expect(fetchSpy.mock.calls[0]?.[0]).toBe(
      'https://forgejo.example.com/api/v1/repos/owner/repo',
    )
    expect(requestHeaders(0).get('Accept')).toBe('application/json')
  })

  test('sends no Authorization header without a token', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse({}))

    await anonymous('/repos/owner/repo')

    expect(requestHeaders(0).has('Authorization')).toBe(false)
  })

  test('sends the token in the form of the Gitea API', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse({}))

    await withToken('/repos/owner/repo')

    expect(requestHeaders(0).get('Authorization')).toBe('token secret')
  })
})

describe('createGiteaClient - errors', () => {
  test('404 is not-found, with the message of the forge', async () => {
    fetchSpy.mockResolvedValueOnce(
      jsonResponse({ message: "The target couldn't be found." }, 404),
    )

    const err = await catchForgeError(anonymous('/repos/owner/nope'))

    expect(err.kind).toBe('not-found')
    expect(err.forgeMessage).toBe("The target couldn't be found.")
    expect(err.message).toBe(
      "Forgejo `example` API error 404 for /repos/owner/nope: The target couldn't be found.",
    )
  })

  for (const status of [401, 403]) {
    test(`${status} is auth-required without a token and token-rejected with one`, async () => {
      fetchSpy.mockResolvedValueOnce(jsonResponse({ message: 'no' }, status))
      fetchSpy.mockResolvedValueOnce(jsonResponse({ message: 'no' }, status))

      expect((await catchForgeError(anonymous('/repos/o/r'))).kind).toBe(
        'auth-required',
      )
      expect((await catchForgeError(withToken('/repos/o/r'))).kind).toBe(
        'token-rejected',
      )
    })
  }

  test('429 is rate-limited', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse({ message: 'slow down' }, 429))

    expect((await catchForgeError(anonymous('/repos/o/r'))).kind).toBe(
      'rate-limited',
    )
  })

  test('5xx with a body that is not JSON is unknown', async () => {
    fetchSpy.mockResolvedValueOnce(new Response('<html>', { status: 502 }))

    const err = await catchForgeError(anonymous('/repos/o/r'))

    expect(err.kind).toBe('unknown')
    expect(err.forgeMessage).toBeUndefined()
  })

  test('a bot protection page with status 200 is unexpected-response', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(
        '<!doctype html><title>Making sure you are not a bot!</title>',
        {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        },
      ),
    )

    const err = await catchForgeError(anonymous('/repos/owner/repo'))

    expect(err.kind).toBe('unexpected-response')
  })
})
