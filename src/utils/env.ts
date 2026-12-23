import * as z from 'zod'

export type Env = Record<string, string | undefined>

function required() {
  return z.string({ error: 'is required' })
}

function positiveInt() {
  const error = 'must be a positive integer'
  return z.coerce.number({ error }).int(error).min(1, error)
}

function timeZone() {
  // Bun.cron accepts only IANA names. Intl also accepts UTC offsets such as
  // "+01:00", so a check with Intl alone is not enough. The digest formats
  // its dates with Intl, so the value must work in both.
  return z.string().superRefine((value, ctx) => {
    try {
      Bun.cron.parse('* * * * *', Date.now(), { tz: value })
      Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions()
    } catch {
      ctx.addIssue({
        code: 'custom',
        message: `must be an IANA time zone, for example "Europe/Rome", got "${value}"`,
      })
    }
  })
}

export const slackEnv = z.object({
  SLACK_BOT_TOKEN: required(),
  SLACK_APP_TOKEN: required(),
})

export const databaseEnv = z.object({
  DATABASE_URL: required(),
  DATABASE_POOL_MAX: positiveInt().default(10),
})

export const jobsEnv = z.object({
  /** Every hour. */
  POLL_CRON: z.string().default('0 * * * *'),
  /** 07:30 in CRON_TZ. */
  DIGEST_CRON: z.string().default('30 7 * * *'),
  CRON_TZ: timeZone().default('UTC'),
  SECURITY_RECHECK_HOURS: positiveInt().default(72),
})

/**
 * Reads the variables of `schema` from the environment. An empty variable
 * counts as not set. Throws one error that names every invalid variable.
 *
 * Each part of the app reads only its own variables, so that a part can be
 * loaded, for example in a test, without the variables of the others.
 */
export function parseEnv<T extends z.ZodType>(
  schema: T,
  env: Env = process.env,
): z.output<T> {
  const set = Object.fromEntries(
    Object.entries(env).filter(
      ([, value]) => value !== undefined && value !== '',
    ),
  )
  const result = schema.safeParse(set)
  if (!result.success) {
    throw new Error(
      result.error.issues
        .map((issue) => `${issue.path.join('.')} ${issue.message}`)
        .join('\n'),
    )
  }

  return result.data
}
