import { createGiteaForge } from './gitea'
import { createGithubForge } from './github'
import type { ForgeTypeInfo } from './config'
import type { Forge, ForgeInstanceConfig } from './types'

export type ForgeType = ForgeTypeInfo & {
  create: (config: ForgeInstanceConfig) => Forge
}

/**
 * Every supported forge type. The key is the name of the type: the prefix of
 * its variables in uppercase, and the name of its default instance.
 */
export const forgeTypes: Record<string, ForgeType> = {
  github: {
    displayName: 'GitHub',
    defaultUrl: 'https://github.com',
    create: createGithubForge,
  },
  // Forgejo and Gitea have no hosted instance that everyone means, so their
  // default instance needs its URL. Both use the same implementation; the two
  // types keep the variables apart in case the APIs drift.
  forgejo: {
    displayName: 'Forgejo',
    create: createGiteaForge,
  },
  gitea: {
    displayName: 'Gitea',
    create: createGiteaForge,
  },
}
