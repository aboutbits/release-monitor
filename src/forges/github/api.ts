import * as z from 'zod'
import { type ForgeClient, readJson } from '@forges/client'
import { latestStableRelease } from '@forges/releases'
import { type GithubApiRelease, githubApiReleaseSchema } from './types'
import type { ForgeRelease } from '@forges/types'

/** A release that is not a draft, so it has a publish time. */
type PublishedGithubRelease = GithubApiRelease & { published_at: string }

function toForgeRelease(r: PublishedGithubRelease): ForgeRelease {
  return {
    id: String(r.id),
    tagName: r.tag_name,
    name: r.name ?? null,
    url: r.html_url,
    publishedAt: r.published_at,
    updatedAt: r.updated_at ?? null,
    body: r.body ?? '',
    isDraft: r.draft,
    isPrerelease: r.prerelease,
  }
}

/**
 * Reads the published releases of a releases response. Drafts are left out:
 * they have no publish time, and a draft keeps its ID when it is published
 * later, so it must not count as known before that.
 */
export async function readPublishedReleases(
  res: Response,
  context: { displayName: string; path: string },
): Promise<ForgeRelease[]> {
  const data = await readJson(res, z.array(githubApiReleaseSchema), context)

  return data
    .filter((r): r is PublishedGithubRelease => r.published_at !== null)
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
  const path = `/repos/${owner}/${repo}/releases?per_page=10`
  const res = await client(path)

  return latestStableRelease(
    await readPublishedReleases(res, { displayName, path }),
  )
}
