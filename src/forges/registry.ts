import { loadForgeConfigs } from './config'
import { forgeTypes } from './forge-types'
import type { Forge, ForgeInstanceConfig } from './types'
import type { Env } from '@utils/env'

let registry: Map<string, Forge> | undefined

function createForge(config: ForgeInstanceConfig): Forge {
  const type = forgeTypes[config.type]
  if (!type) {
    throw new Error(`Unsupported forge type: "${config.type}"`)
  }

  return type.create(config)
}

/**
 * Builds the forges from the environment. Throws when the configuration is
 * invalid. The app calls this at start, so that it fails before it serves a
 * command; without the call, the first use of a forge builds them.
 */
export function initForges(env: Env = process.env): Forge[] {
  registry = new Map(
    loadForgeConfigs(env, forgeTypes).map((config) => [
      config.name,
      createForge(config),
    ]),
  )

  return [...registry.values()]
}

function forges(): Map<string, Forge> {
  if (!registry) {
    initForges()
  }

  return registry ?? new Map<string, Forge>()
}

/** The name as the registry stores it. A user may type the spelling of the variable, e.g. `my_company`. */
export function normalizeForgeName(name: string): string {
  return name.toLowerCase().replaceAll('_', '-')
}

export function getForge(name: string): Forge {
  const forge = tryGetForge(name)
  if (!forge) {
    throw new Error(
      `Forge "${name}" is not configured. Configured forges: ${listForges()
        .map((f) => f.name)
        .join(', ')}`,
    )
  }

  return forge
}

export function tryGetForge(name: string): Forge | null {
  return forges().get(normalizeForgeName(name)) ?? null
}

export function listForges(): Forge[] {
  return [...forges().values()]
}
