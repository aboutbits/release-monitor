import { classifyRelease } from '@classify/stable'
import type { ForgeRelease, PollResult } from './types'

function isStable(release: ForgeRelease): boolean {
  return classifyRelease({
    tagName: release.tagName,
    name: release.name,
    body: release.body,
    isDraft: release.isDraft,
    isPrerelease: release.isPrerelease,
  }).stable
}

function newestFirst(releases: ForgeRelease[]): ForgeRelease[] {
  return releases.toSorted((a, b) =>
    Temporal.Instant.compare(
      Temporal.Instant.from(b.publishedAt),
      Temporal.Instant.from(a.publishedAt),
    ),
  )
}

/** Returns the newest stable release, or null if there are none. */
export function latestStableRelease(
  releases: ForgeRelease[],
): ForgeRelease | null {
  return newestFirst(releases).find(isStable) ?? null
}

/**
 * Splits the published releases of one page into new and known ones, by their
 * ID: a release is known when its ID is at or below `lastKnownId`. Both lists
 * hold only stable releases, newest first. `maxKnownId` counts every release,
 * so that a prerelease is not looked at again on the next poll.
 */
export function partitionReleases(
  published: ForgeRelease[],
  lastKnownId: string | undefined,
): Pick<PollResult, 'releases' | 'knownReleases' | 'maxKnownId'> {
  const releases: ForgeRelease[] = []
  const knownReleases: ForgeRelease[] = []
  const lastKnown = lastKnownId ? BigInt(lastKnownId) : null
  let maxSeen = lastKnown ?? 0n

  for (const release of newestFirst(published)) {
    const id = BigInt(release.id)
    const isKnown = lastKnown !== null && id <= lastKnown

    if (!isKnown && id > maxSeen) {
      maxSeen = id
    }

    if (!isStable(release)) {
      continue
    }

    if (isKnown) {
      knownReleases.push(release)
    } else {
      releases.push(release)
    }
  }

  return {
    releases,
    knownReleases,
    maxKnownId: maxSeen > 0n ? String(maxSeen) : null,
  }
}
