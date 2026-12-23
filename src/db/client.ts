import { drizzle } from 'drizzle-orm/bun-sql'
import { databaseEnv, parseEnv } from '@utils/env'

const { DATABASE_URL, DATABASE_POOL_MAX } = parseEnv(databaseEnv)

export const db = drizzle({
  connection: {
    url: DATABASE_URL,
    max: DATABASE_POOL_MAX,
  },
})
