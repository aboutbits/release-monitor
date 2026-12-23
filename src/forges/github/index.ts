import { fetchLatestStableRelease, verifyRepository } from './api'
import { createGithubClient } from './client'
import { pollGithubReleases } from './poller'
import type { Forge, ForgeInstanceConfig } from '@forges/types'

export function createGithubForge(config: ForgeInstanceConfig): Forge {
  const { name, type, displayName, url, token } = config
  const client = createGithubClient(config)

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
      pollGithubReleases(client, displayName, owner, repo, opts),
  }
}
