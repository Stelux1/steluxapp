import type {Row} from './types.ts';

export const revisionField=(type:string)=>type==='ITP'?'itpRevNo':type==='ITP 2'?'itp2RevNo':'revNo';
export function currentRevision(rows:Record<string,Row[]>,isoId:string,type='ISO'){
  const iso=rows.isometrics?.find(r=>r.id===isoId);const field=revisionField(type);
  return String(iso?.[field]??(rows.revisions||[]).filter(r=>!r._archived&&r.isoId===isoId&&r.type===type).sort((a,b)=>b._createdAt.localeCompare(a._createdAt))[0]?.revNo??'0');
}
export function nextRevision(rows:Record<string,Row[]>,isoId:string,type='ISO'){
  const current=currentRevision(rows,isoId,type);return /^\d+$/.test(current)?String(Number(current)+1):'';
}
export function materialQuantityLog(rows:Record<string,Row[]>,requirement:Row){
  const changes=(rows.material_quantity_changes||[]).filter(r=>!r._archived&&r.requirementId===requirement.id).sort((a,b)=>Number(a.sequence)-Number(b.sequence));
  return {beginning:Number(changes[0]?.previousQuantity??requirement.quantity),current:Number(requirement.quantity),changes};
}

/** Revision numbers may be alphanumeric or reused. Resolve the actual current row before removing it. */
export function revisionRemoval(iso: Row, revisions: Row[], target: Row) {
  const field = revisionField(String(target.type));
  const history = revisions.filter(r => !r._archived && r.isoId === iso.id && r.type === target.type)
    .sort((a, b) => b._createdAt.localeCompare(a._createdAt) || b.id.localeCompare(a.id));
  const current = history.find(r => r.revNo === (iso[field] ?? history[0]?.revNo));
  const remaining = history.filter(r => r.id !== target.id);
  const previous = remaining.find(r => r.revNo === target.previousRev) ?? remaining[0];
  return { field, currentId: current?.id, replacement: String(previous?.revNo ?? '0') };
}
