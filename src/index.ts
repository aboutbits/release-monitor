import { migrate } from 'drizzle-orm/bun-sql/migrator'
import { app } from '@bot/app'
import '@bot/commands/index'
import { db } from '@db/client'
import { DB_SCHEMA, repositories } from '@db/schema'
import { initForges } from '@forges/registry'
import { runDigestJob } from '@jobs/digest'
import { runPollJob } from '@jobs/poll'
import { CRON_TZ, DIGEST_CRON, POLL_CRON } from '@jobs/schedule'

// Before the migration, so that an invalid configuration changes nothing.
const forges = initForges()

await migrate(db, {
  migrationsFolder: './drizzle',
  migrationsSchema: DB_SCHEMA,
})
console.log('Migrations applied')

console.log(
  `Forges: ${forges.map((f) => `${f.name} (${f.type}, ${f.url}${f.authenticated ? '' : ', no token'})`).join(', ')}`,
)

// The name of a forge is its identity in the database. After a rename or a
// removal in the environment, its repositories stay, but are not polled.
const trackedForges = await db
  .selectDistinct({ forge: repositories.forge })
  .from(repositories)
for (const { forge } of trackedForges) {
  if (!forges.some((f) => f.name === forge)) {
    console.warn(
      `Forge "${forge}" has tracked repositories, but is not configured. They are not polled.`,
    )
  }
}

const pollCron = Bun.cron(
  POLL_CRON,
  async () => {
    console.log('Poll job - started')
    await runPollJob().catch((err: unknown) => {
      console.error('Poll job - error:', err)
    })
    console.log('Poll job - finished')
  },
  { tz: CRON_TZ },
)

const digestCron = Bun.cron(
  DIGEST_CRON,
  async () => {
    console.log('Digest job - started')
    await runDigestJob().catch((err: unknown) => {
      console.error('Digest job - error:', err)
    })
    console.log('Digest job - finished')
  },
  { tz: CRON_TZ },
)

await app.start()
console.log('Bolt app started (socket mode)')

pollCron.ref()
digestCron.ref()
console.log(
  `Poll cron: ${POLL_CRON} - Digest cron: ${DIGEST_CRON} - Time zone: ${CRON_TZ}`,
)

process.on('SIGTERM', () => {
  void shutdown()
})
process.on('SIGINT', () => {
  void shutdown()
})

async function shutdown() {
  console.log('Shutting down...')
  pollCron.unref()
  digestCron.unref()
  await app.stop()
  process.exit(0)
}
