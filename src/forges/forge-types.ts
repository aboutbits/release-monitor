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
}
