import { basename } from 'node:path';
import { PQR_PART, PQR_LIMIT } from '../shared/pqr-transfer.ts';
import { PQR_DOCUMENT_TYPE } from '../shared/wps.ts';
import { AppError, type Store, type Actor } from './store.ts';
import type { documentStorage } from './documents.ts';

// A request may arrive at any serverless instance. Keep only one pending PDF per
// account and PQR, and publish an attachment only after receiving all bytes.
export function savePqrPart(store: Store, docs: ReturnType<typeof documentStorage>, actor: Actor,
  pqr: string, body: Record<string, unknown>, bytes?: Buffer) {
  const { token, name } = body;
  const size = Number(body.size), offset = Number(body.offset);
  if (typeof token !== 'string' || !/^[a-f0-9-]{36}$/i.test(token) ||
      typeof name !== 'string' || basename(name) !== name || /[\r\n\\]/.test(name) || name.length > 255 || !/\.pdf$/i.test(name) ||
      !Number.isSafeInteger(size) || size <= PQR_PART || size >= PQR_LIMIT ||
      !Number.isSafeInteger(offset) || offset < 0 || offset >= size || offset % PQR_PART ||
      !bytes || bytes.length !== Math.min(PQR_PART, size - offset) ||
      (!offset && !bytes.subarray(0,1024).includes('%PDF-'))) throw new AppError(422,'Invalid PDF or incomplete upload part.');
  return store.transaction(() => {
    const db = store.db;
    if (db.dialect !== 'postgres' || !db.prepare("SELECT to_regclass('stelux.pqr_transfers') AS name").get()?.name) {
      db.exec('CREATE TABLE IF NOT EXISTS pqr_transfers (owner_id TEXT NOT NULL, pqr_id TEXT NOT NULL, token TEXT NOT NULL, filename TEXT NOT NULL, total INTEGER NOT NULL, received INTEGER NOT NULL, expires BIGINT NOT NULL, content TEXT NOT NULL, PRIMARY KEY(owner_id,pqr_id))');
      if (db.dialect === 'postgres') db.exec('ALTER TABLE pqr_transfers ENABLE ROW LEVEL SECURITY; REVOKE ALL ON pqr_transfers FROM PUBLIC');
    }
    const now = Date.now(), expires = now + 30 * 60_000;
    db.prepare('DELETE FROM pqr_transfers WHERE expires <= ?').run(now);
    const clear = () => db.prepare('DELETE FROM pqr_transfers WHERE owner_id=? AND pqr_id=?').run(actor.id,pqr);
    if (!offset) {
      clear();
      db.prepare('INSERT INTO pqr_transfers VALUES (?,?,?,?,?,?,?,?)').run(actor.id,pqr,token,name,size,bytes.length,expires,bytes.toString('base64'));
      return { received: bytes.length };
    }
    const pending = db.prepare('SELECT content FROM pqr_transfers WHERE owner_id=? AND pqr_id=? AND token=? AND filename=? AND total=? AND received=?')
      .get(actor.id,pqr,token,name,size,offset);
    if (!pending) throw new AppError(409,'Upload interrupted. Please reselect the PDF and try again.');
    const file = Buffer.concat([Buffer.from(String(pending.content),'base64'),bytes]);
    if (file.length !== offset + bytes.length) throw new AppError(422,'Incomplete PDF.');
    if (file.length < size) {
      db.prepare('UPDATE pqr_transfers SET received=?, expires=?, content=? WHERE owner_id=? AND pqr_id=?').run(file.length,expires,file.toString('base64'),actor.id,pqr);
      return {received:file.length};
    }
    const record = store.create('attachments',{entityType:'pqr',entityId:pqr,documentType:PQR_DOCUMENT_TYPE,name,size,mime:'application/pdf'},actor);
    docs.saveBytes(record.id,file);
    clear();
    return {received:file.length,record};
  });
}
