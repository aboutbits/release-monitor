import {
  fetchLatestStableRelease,
  pollGiteaReleases,
  verifyRepository,
} from './api'
import { createGiteaClient } from './client'
import type { Forge, ForgeInstanceConfig } from '@forges/types'

/** Builds a Gitea or a Forgejo instance: both serve the same API for releases. */
export function createGiteaForge(config: ForgeInstanceConfig): Forge {
  const { name, type, displayName, url, token } = config
  const client = createGiteaClient(config)

  return {
    name,
    type,
    displayName,
    url,
    authenticated: token !== undefined,
    getRepositoryUrl: (owner, repo) => `${url}/${owner}/${repo}`,
    verifyRepository: (owner, repo) => verifyRepository(client, owner, repo),
    fetchLatestStableRelease: (owner, repo) =>
      fetchLatestStableRelease(client, displayName, owner, repo),
    pollReleases: (owner, repo, opts) =>
      pollGiteaReleases(client, displayName, owner, repo, opts),
  }
}
