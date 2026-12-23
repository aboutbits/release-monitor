import { jobsEnv, parseEnv } from '@utils/env'

export const {
  POLL_CRON,
  DIGEST_CRON,
  /** Time zone of the cron schedules and of the dates in the digest. */
  CRON_TZ,
  SECURITY_RECHECK_HOURS,
} = parseEnv(jobsEnv)
