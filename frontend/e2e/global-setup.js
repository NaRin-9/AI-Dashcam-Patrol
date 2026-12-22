import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import pg from 'pg'

export default async function globalSetup() {
  const dsn = process.env.E2E_DATABASE_DSN
  if (!dsn) return
  if (new URL(dsn).pathname !== '/dashcam_patrol_test') {
    throw new Error('E2E_DATABASE_DSN must point to dashcam_patrol_test')
  }

  const db = new pg.Client({ connectionString: dsn })
  const created = []
  await db.connect()
  try {
    for (const role of ['user', 'admin', 'superadmin']) {
      const username = process.env[`E2E_${role.toUpperCase()}_USERNAME`]
      const password = process.env[`E2E_${role.toUpperCase()}_PASSWORD`]
      if (!username || !password) continue
      const existing = await db.query(`SELECT u.id, r.name AS role FROM users u JOIN roles r ON r.id=u.role_id WHERE u.username=$1`, [username])
      if (existing.rowCount) {
        if (existing.rows[0].role !== role) throw new Error(`${username} exists in the E2E database with role ${existing.rows[0].role}; expected ${role}`)
        continue
      }
      const passwordHash = await hash(password, 10)
      const inserted = await db.query(`INSERT INTO users(username,email,password_hash,role_id) VALUES($1,$2,$3,(SELECT id FROM roles WHERE name=$4)) RETURNING id`, [username, `e2e-${role}-${randomUUID()}@example.test`, passwordHash, role])
      created.push(inserted.rows[0].id)
    }
  } catch (error) {
    await db.end()
    throw error
  }
  await db.end()

  return async () => {
    if (!created.length) return
    const cleanup = new pg.Client({ connectionString: dsn })
    await cleanup.connect()
    try {
      for (const id of created) {
        await cleanup.query(`DELETE FROM detection_reviews WHERE detection_id IN (SELECT d.id FROM detections d JOIN video_uploads v ON v.id=d.video_id WHERE v.uploaded_by=$1)`, [id])
        await cleanup.query(`DELETE FROM detections WHERE video_id IN (SELECT id FROM video_uploads WHERE uploaded_by=$1)`, [id])
        await cleanup.query(`DELETE FROM video_uploads WHERE uploaded_by=$1`, [id])
        await cleanup.query(`DELETE FROM refresh_tokens WHERE user_id=$1`, [id])
        await cleanup.query(`DELETE FROM users WHERE id=$1`, [id])
      }
    } finally {
      await cleanup.end()
    }
  }
}
