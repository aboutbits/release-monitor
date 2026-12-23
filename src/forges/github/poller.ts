import { partitionReleases } from '@forges/releases'
import { readPublishedReleases } from './api'
import type { ForgeClient } from '@forges/client'
import type { PollResult } from '@forges/types'

const RELEASES_PER_PAGE = 25

export async function pollGithubReleases(
  client: ForgeClient,
  displayName: string,
  owner: string,
  repo: string,
  opts: { lastKnownId?: string; pollToken?: string },
): Promise<PollResult> {
  const extraHeaders: Record<string, string> = {}
  if (opts.pollToken) {
    extraHeaders['If-None-Match'] = opts.pollToken
  }

  const path = `/repos/${owner}/${repo}/releases?per_page=${RELEASES_PER_PAGE}`
  const response = await client(path, extraHeaders)

  if (response.status === 304) {
    return {
      releases: [],
      knownReleases: [],
      pollToken: opts.pollToken,
      notModified: true,
      maxKnownId: opts.lastKnownId ?? null,
    }
  }

  const pollToken = response.headers.get('etag') ?? undefined
  const remaining = response.headers.get('x-ratelimit-remaining')
  if (remaining !== null && parseInt(remaining, 10) < 500) {
    console.warn(
      `${displayName} rate limit low: ${remaining} requests remaining`,
    )
  }

  const published = await readPublishedReleases(response, {
    displayName,
    path,
  })

  return {
    ...partitionReleases(published, opts.lastKnownId),
    pollToken,
    notModified: false,
  }
}
