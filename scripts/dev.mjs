import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import { parse } from 'dotenv'
import EmbeddedPostgres from 'embedded-postgres'
import concurrently from 'concurrently'

const databaseDir = resolve('.local/postgres')
const fresh = !existsSync(resolve(databaseDir, 'PG_VERSION'))
if (!existsSync('.env') && fresh) {
  const template = readFileSync('.env.example', 'utf8')
  writeFileSync('.env', template.replace('POSTGRES_PASSWORD=',
    'POSTGRES_PASSWORD=' + randomBytes(24).toString('hex')), { flag: 'wx', mode: 0o600 })
}
const env = parse(readFileSync('.env'))
if (!env.POSTGRES_PASSWORD) throw new Error('Set POSTGRES_PASSWORD in .env')
mkdirSync('.local', { recursive: true, mode: 0o700 })
const pg = new EmbeddedPostgres({
  databaseDir, user: 'blackbox', password: env.POSTGRES_PASSWORD,
  port: Number(env.POSTGRES_PORT), persistent: true, authMethod: 'scram-sha-256',
  postgresFlags: ['-h', '127.0.0.1', '-k', ''],
})
if (fresh) await pg.initialise()
await pg.start()
try {
  const client = pg.getPgClient('postgres', '127.0.0.1')
  await client.connect()
  try {
    const result = await client.query("SELECT 1 FROM pg_database WHERE datname = 'blackbox'")
    if (!result.rowCount) await client.query('CREATE DATABASE blackbox')
  } finally {
    await client.end()
  }
  const { result } = concurrently(['npm:api', 'npm:web'], {
    killOthersOn: ['failure', 'success'],
  })
  await result.catch(events => {
    if (events.some(e => !e.killed && !['SIGINT', 'SIGTERM', 0, 130, 143].includes(e.exitCode))) process.exitCode = 1
  })
} finally {
  await pg.stop()
}
