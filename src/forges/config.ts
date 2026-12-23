import * as z from 'zod'
import type { ForgeInstanceConfig } from './types'
import type { Env } from '@utils/env'

/** What the configuration needs to know about a forge type. */
export type ForgeTypeInfo = {
  displayName: string
  /** URL of the default instance when `<TYPE>_URL` is not set. Without it, the default instance needs `<TYPE>_URL`. */
  defaultUrl?: string
}

const NAME_SUFFIX_RE = /^[A-Z0-9]+(_[A-Z0-9]+)*$/

const instanceSchema = z.object({
  name: z.string(),
  type: z.string(),
  displayName: z.string(),
  url: z
    .url({ protocol: /^https?$/, error: 'must be an http or https URL' })
    .refine(
      (value) => {
        // A value that is not a URL already has the issue above.
        if (!URL.canParse(value)) {
          return true
        }

        const { username, password, search, hash } = new URL(value)
        return !username && !password && !search && !hash
      },
      { error: 'must not contain credentials, a query or a fragment' },
    )
    .transform((value) => value.replace(/\/+$/, '')),
  token: z.string().optional(),
})

/**
 * Reads the forge instances from the environment. Every forge type has the
 * same two variables, in two forms:
 *
 * - `<TYPE>_URL` and `<TYPE>_TOKEN` are the default instance of the type. Its
 *   name is the type, e.g. `github`.
 * - `<TYPE>_URL_<NAME>` and `<TYPE>_TOKEN_<NAME>` are an extra instance. Its
 *   name is `<NAME>` in lowercase with dashes for the underscores, e.g.
 *   `GITHUB_URL_MY_COMPANY` is `my-company`.
 *
 * An instance exists when its URL is set, or when its token is set and the
 * type has a default URL. An empty variable counts as not set. Throws one
 * error that names every problem.
 */
export function loadForgeConfigs(
  env: Env,
  forgeTypes: Record<string, ForgeTypeInfo>,
): ForgeInstanceConfig[] {
  const errors: string[] = []
  const configs: ForgeInstanceConfig[] = []
  const read = (key: string) => (env[key] === '' ? undefined : env[key])

  function add(
    urlKey: string,
    candidate: Omit<ForgeInstanceConfig, 'url'> & { url: string },
  ): void {
    const result = instanceSchema.safeParse(candidate)
    if (!result.success) {
      errors.push(
        ...result.error.issues.map((issue) => `${urlKey} ${issue.message}`),
      )
      return
    }

    if (configs.some((c) => c.name === result.data.name)) {
      errors.push(
        `${urlKey}: the forge name "${result.data.name}" is used more than once`,
      )
      return
    }

    configs.push(result.data)
  }

  for (const [type, { displayName, defaultUrl }] of Object.entries(
    forgeTypes,
  )) {
    const prefix = type.toUpperCase()

    // The default instance of the type.
    const url = read(`${prefix}_URL`) ?? defaultUrl
    const token = read(`${prefix}_TOKEN`)
    if (read(`${prefix}_URL`) ?? token) {
      if (url === undefined) {
        errors.push(`${prefix}_TOKEN is set, but ${prefix}_URL is missing`)
      } else {
        add(`${prefix}_URL`, { name: type, type, displayName, url, token })
      }
    }

    // The extra instances of the type.
    const variableRe = new RegExp(`^${prefix}_(?:URL|TOKEN)_(.*)$`, 's')
    const suffixes = Object.keys(env)
      .filter((key) => read(key) !== undefined)
      .map((key) => variableRe.exec(key)?.[1])
      .filter((suffix) => suffix !== undefined)

    for (const suffix of [...new Set(suffixes)].sort()) {
      const urlKey = `${prefix}_URL_${suffix}`
      const tokenKey = `${prefix}_TOKEN_${suffix}`

      if (!NAME_SUFFIX_RE.test(suffix)) {
        errors.push(
          `${read(urlKey) === undefined ? tokenKey : urlKey}: the forge name "${suffix}" must be uppercase letters and digits, in groups separated by single underscores`,
        )
        continue
      }

      const name = suffix.toLowerCase().replaceAll('_', '-')
      if (name in forgeTypes) {
        errors.push(
          `${urlKey}: "${name}" is the name of a forge type. Its instance is configured with ${suffix}_URL and ${suffix}_TOKEN`,
        )
        continue
      }

      const instanceUrl = read(urlKey)
      if (instanceUrl === undefined) {
        errors.push(`${tokenKey} is set, but ${urlKey} is missing`)
        continue
      }

      add(urlKey, {
        name,
        type,
        displayName: `${displayName} \`${name}\``,
        url: instanceUrl,
        token: read(tokenKey),
      })
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `Invalid forge configuration:\n${errors.map((e) => `- ${e}`).join('\n')}`,
    )
  }

  if (configs.length === 0) {
    throw new Error(
      'No forge is configured. Set GITHUB_TOKEN to follow repositories on github.com, or see installation.md for other forges.',
    )
  }

  return configs
}
