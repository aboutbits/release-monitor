import * as z from 'zod'
import { type ForgeClient, readJson } from '@forges/client'
import { latestStableRelease, partitionReleases } from '@forges/releases'
import { type GiteaApiRelease, giteaApiReleaseSchema } from './types'
import type { ForgeRelease, PollResult } from '@forges/types'

const RELEASES_PER_PAGE = 25

type PublishedGiteaRelease = GiteaApiRelease & { published_at: string }

function toForgeRelease(r: PublishedGiteaRelease): ForgeRelease {
  return {
    id: String(r.id),
    tagName: r.tag_name,
    name: r.name ?? null,
    url: r.html_url,
    publishedAt: r.published_at,
    updatedAt: null,
    body: r.body ?? '',
    isDraft: r.draft,
    isPrerelease: r.prerelease,
  }
}

/**
 * Fetches the newest releases of a repository. Drafts are left out: a draft
 * keeps its ID when it is published later, so it must not count as known
 * before that. A token with write access gets them from the API.
 */
async function fetchPublishedReleases(
  client: ForgeClient,
  displayName: string,
  owner: string,
  repo: string,
  limit: number,
): Promise<ForgeRelease[]> {
  const path = `/repos/${owner}/${repo}/releases?limit=${limit}`
  const res = await client(path)
  const data = await readJson(res, z.array(giteaApiReleaseSchema), {
    displayName,
    path,
  })

  return data
    .filter(
      (r): r is PublishedGiteaRelease =>
        !r.draft && typeof r.published_at === 'string',
    )
    .map(toForgeRelease)
}

export async function verifyRepository(
  client: ForgeClient,
  owner: string,
  repo: string,
): Promise<void> {
  await client(`/repos/${owner}/${repo}`)
}

/** Returns the newest stable release, or null if there are none. */
export async function fetchLatestStableRelease(
  client: ForgeClient,
  displayName: string,
  owner: string,
  repo: string,
): Promise<ForgeRelease | null> {
  return latestStableRelease(
    await fetchPublishedReleases(client, displayName, owner, repo, 10),
  )
}

/**
 * The API has no ETag for the release list, so every poll reads the page and
 * the result has no poll token.
 */
export async function pollGiteaReleases(
  client: ForgeClient,
  displayName: string,
  owner: string,
  repo: string,
  opts: { lastKnownId?: string },
): Promise<PollResult> {
  const published = await fetchPublishedReleases(
    client,
    displayName,
    owner,
    repo,
    RELEASES_PER_PAGE,
  )

  return {
    ...partitionReleases(published, opts.lastKnownId),
    notModified: false,
  }
}
