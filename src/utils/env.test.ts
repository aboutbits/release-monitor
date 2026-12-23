import { describe, expect, test } from 'bun:test'
import { databaseEnv, jobsEnv, parseEnv, slackEnv } from './env'

describe('parseEnv', () => {
  test('returns the variables of the schema and ignores the others', () => {
    expect(
      parseEnv(slackEnv, {
        SLACK_BOT_TOKEN: 'xoxb-1',
        SLACK_APP_TOKEN: 'xapp-1',
        DATABASE_URL: 'postgres://localhost/app',
      }),
    ).toEqual({ SLACK_BOT_TOKEN: 'xoxb-1', SLACK_APP_TOKEN: 'xapp-1' })
  })

  test('names every missing variable in one error', () => {
    expect(() => parseEnv(slackEnv, {})).toThrow(
      'SLACK_BOT_TOKEN is required\nSLACK_APP_TOKEN is required',
    )
  })

  test('counts an empty variable as not set', () => {
    expect(() => parseEnv(databaseEnv, { DATABASE_URL: '' })).toThrow(
      'DATABASE_URL is required',
    )
    expect(
      parseEnv(databaseEnv, {
        DATABASE_URL: 'postgres://localhost/app',
        DATABASE_POOL_MAX: '',
      }).DATABASE_POOL_MAX,
    ).toBe(10)
  })
})

describe('databaseEnv', () => {
  const DATABASE_URL = 'postgres://localhost/app'

  test('reads the pool size as a number', () => {
    expect(
      parseEnv(databaseEnv, { DATABASE_URL, DATABASE_POOL_MAX: '25' }),
    ).toEqual({ DATABASE_URL, DATABASE_POOL_MAX: 25 })
  })

  for (const value of ['0', '-1', '1.5', 'ten']) {
    test(`throws for the pool size "${value}"`, () => {
      expect(() =>
        parseEnv(databaseEnv, { DATABASE_URL, DATABASE_POOL_MAX: value }),
      ).toThrow('DATABASE_POOL_MAX must be a positive integer')
    })
  }
})

describe('jobsEnv', () => {
  test('uses the defaults when no variable is set', () => {
    expect(parseEnv(jobsEnv, {})).toEqual({
      POLL_CRON: '0 * * * *',
      DIGEST_CRON: '30 7 * * *',
      CRON_TZ: 'UTC',
      SECURITY_RECHECK_HOURS: 72,
    })
  })

  test('returns a valid IANA time zone', () => {
    expect(parseEnv(jobsEnv, { CRON_TZ: 'Europe/Rome' }).CRON_TZ).toBe(
      'Europe/Rome',
    )
  })

  test('throws for a UTC offset, which Bun.cron does not accept', () => {
    expect(() => parseEnv(jobsEnv, { CRON_TZ: '+01:00' })).toThrow(
      'CRON_TZ must be an IANA time zone, for example "Europe/Rome", got "+01:00"',
    )
  })

  test('throws for an invalid time zone', () => {
    expect(() => parseEnv(jobsEnv, { CRON_TZ: 'Invalid/Zone' })).toThrow(
      'CRON_TZ must be an IANA time zone, for example "Europe/Rome", got "Invalid/Zone"',
    )
  })

  test('throws for re-check hours that are not a positive integer', () => {
    expect(() => parseEnv(jobsEnv, { SECURITY_RECHECK_HOURS: '0' })).toThrow(
      'SECURITY_RECHECK_HOURS must be a positive integer',
    )
  })
})
