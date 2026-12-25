import { useEffect, useMemo, useState } from 'react';
import { api, post } from './api.ts';
import { useWorkspace } from './context.tsx';
import type { Row } from '../shared/types.ts';

export function useStandardMaterials(local: Row[]) {
  const { canRecord, hasFeature, notify } = useWorkspace();
  const allowed = hasFeature('pilots') && canRecord('materials');
  const [catalog,setCatalog] = useState<Row[]>([]);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api<Row[]>('/standard-materials').then(rows => { if (active) setCatalog(rows); })
      .catch(() => { if (active) notify('Standard materials could not be loaded. Refresh to try again.', 'warning'); });
    return () => { active = false; };
  },[allowed]);
  return useMemo(() => {
    if (!allowed) return local;
    const existing = new Set(local.map(row => String(row.materialNo).toLowerCase()));
    return local.concat(catalog.filter(row => !existing.has(String(row.materialNo).toLowerCase())));
  },[catalog,local,allowed]);
}

export async function resolveStandard(values: Record<string,unknown>, certificate = false) {
  if (!String(values.materialId || '').startsWith('standard-')) return values;
  const row = await post<Row>('/standard-materials', { id: values.materialId });
  return { ...values, materialId: row.id, ...(certificate && row.partId && !values.materialPartId ? {materialPartId:row.partId} : {}),
    ...(certificate && row.typeId && !values.materialTypeId ? {materialTypeId:row.typeId} : {}) };
}
