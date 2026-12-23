import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { ForgeError } from '@forges/types'
import {
  fetchLatestStableRelease,
  pollGiteaReleases,
  verifyRepository,
} from './api'
import type { ForgeClient } from '@forges/client'

const client = mock<ForgeClient>()
const NAME = 'Forgejo `example`'

beforeEach(() => {
  client.mockReset()
})

/** A release in the shape Forgejo 17 returns, with the fields that are not in use shortened. */
function apiRelease(
  id: number,
  tag: string,
  publishedAt: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    tag_name: tag,
    target_commitish: 'main',
    name: `Release ${tag}`,
    body: 'Bug fixes:\r\n\r\n- fix a panic (#1542)',
    url: `https://forgejo.example.com/api/v1/repos/owner/repo/releases/${id}`,
    html_url: `https://forgejo.example.com/owner/repo/releases/tag/${tag}`,
    tarball_url: `https://forgejo.example.com/owner/repo/archive/${tag}.tar.gz`,
    hide_archive_links: false,
    draft: false,
    prerelease: false,
    created_at: publishedAt,
    published_at: publishedAt,
    author: { id: 2, login: 'someone' },
    assets: [],
    archive_download_count: { zip: 0, tar_gz: 0 },
    ...overrides,
  }
}

// One page of releases, newest first as the API returns it.
const PAGE = [
  apiRelease(17655, 'v3.0.0-beta1', '2026-11-25T11:14:35Z', {
    prerelease: true,
  }),
  apiRelease(17654, 'v2.6.0', '2026-11-24T16:19:21Z'),
  apiRelease(17358, 'v2.5.0', '2026-10-06T09:00:00Z'),
  apiRelease(16134, 'v2.4.1', '2026-08-11T09:00:00Z'),
]

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json;charset=utf-8' },
  })
}

function tags(releases: { tagName: string }[]): string[] {
  return releases.map((r) => r.tagName)
}

describe('verifyRepository', () => {
  test('requests the repository', async () => {
    client.mockResolvedValueOnce(jsonResponse({ id: 1 }))

    await verifyRepository(client, 'owner', 'repo')

    expect(client).toHaveBeenCalledWith('/repos/owner/repo')
  })
})

describe('fetchLatestStableRelease', () => {
  test('skips the prerelease and returns the newest stable release', async () => {
    client.mockResolvedValueOnce(jsonResponse(PAGE))

    const release = await fetchLatestStableRelease(
      client,
      NAME,
      'owner',
      'repo',
    )

    expect(client).toHaveBeenCalledWith('/repos/owner/repo/releases?limit=10')
    expect(release).toEqual({
      id: '17654',
      tagName: 'v2.6.0',
      name: 'Release v2.6.0',
      url: 'https://forgejo.example.com/owner/repo/releases/tag/v2.6.0',
      publishedAt: '2026-11-24T16:19:21Z',
      updatedAt: null,
      body: 'Bug fixes:\r\n\r\n- fix a panic (#1542)',
      isDraft: false,
      isPrerelease: false,
    })
  })

  test('returns null for a repository without releases', async () => {
    client.mockResolvedValueOnce(jsonResponse([]))

    expect(
      await fetchLatestStableRelease(client, NAME, 'owner', 'repo'),
    ).toBeNull()
  })
})

describe('pollGiteaReleases', () => {
  test('first poll: every stable release is new, and there is no poll token', async () => {
    client.mockResolvedValueOnce(jsonResponse(PAGE))

    const result = await pollGiteaReleases(client, NAME, 'owner', 'repo', {})

    expect(client).toHaveBeenCalledWith('/repos/owner/repo/releases?limit=25')
    expect(tags(result.releases)).toEqual(['v2.6.0', 'v2.5.0', 'v2.4.1'])
    expect(result.knownReleases).toEqual([])
    expect(result.notModified).toBe(false)
    expect(result.pollToken).toBeUndefined()
    // The prerelease counts for the highest ID, so it is not looked at again.
    expect(result.maxKnownId).toBe('17655')
  })

  test('splits the page at the last known ID', async () => {
    client.mockResolvedValueOnce(jsonResponse(PAGE))

    const result = await pollGiteaReleases(client, NAME, 'owner', 'repo', {
      lastKnownId: '17358',
    })

    expect(tags(result.releases)).toEqual(['v2.6.0'])
    expect(tags(result.knownReleases)).toEqual(['v2.5.0', 'v2.4.1'])
    expect(result.maxKnownId).toBe('17655')
  })

  test('nothing new: echoes the last known ID', async () => {
    client.mockResolvedValueOnce(jsonResponse(PAGE))

    const result = await pollGiteaReleases(client, NAME, 'owner', 'repo', {
      lastKnownId: '17655',
    })

    expect(result.releases).toEqual([])
    expect(result.maxKnownId).toBe('17655')
  })

  test('leaves a draft out, so that it is new when it is published', async () => {
    client.mockResolvedValueOnce(
      jsonResponse([
        apiRelease(17700, 'v2.7.0', '2026-12-01T09:00:00Z', { draft: true }),
        ...PAGE,
      ]),
    )

    const result = await pollGiteaReleases(client, NAME, 'owner', 'repo', {
      lastKnownId: '17655',
    })

    expect(result.releases).toEqual([])
    expect(result.maxKnownId).toBe('17655')
  })

  test('throws unexpected-response when a release has another shape', async () => {
    client.mockResolvedValueOnce(
      jsonResponse([{ ...PAGE[1], tag_name: undefined }]),
    )

    const err: unknown = await pollGiteaReleases(
      client,
      NAME,
      'owner',
      'repo',
      {},
    ).catch((e: unknown) => e)

    expect(err).toBeInstanceOf(ForgeError)
    expect((err as ForgeError).kind).toBe('unexpected-response')
    expect((err as ForgeError).message).toStartWith(
      'Forgejo `example` API returned an unexpected response for /repos/owner/repo/releases?limit=25: 0.tag_name: ',
    )
  })
})
