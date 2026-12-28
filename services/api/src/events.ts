import type { Db } from './db.ts';

export async function addEvent(db: Db, jobId: string, type: string, actorId: string | null = null, data: object = {}) {
  await db.query('insert into job_events (job_id, type, actor_id, data) values ($1, $2, $3, $4)',
    [jobId, type, actorId, JSON.stringify(data)]);
}

export async function audit(db: Db, actorId: string, action: string, entity: string, entityId: string | null, data: object = {}) {
  await db.query('insert into audit_log (actor_id, action, entity, entity_id, data) values ($1, $2, $3, $4, $5)',
    [actorId, action, entity, entityId, JSON.stringify(data)]);
}
