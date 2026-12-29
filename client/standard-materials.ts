import { useEffect, useMemo, useState } from 'react';
import { api, post } from './api.ts';
import { useWorkspace } from './context.tsx';
import type { Row } from '../shared/types.ts';

export function useStandardMaterials(local: Row[]) {
  const { canRecord, hasFeature, notify, siteId, rows } = useWorkspace();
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
    const used = new Set(['iso_materials','order_lines','rfq_lines','certifications'].flatMap(key =>
      (rows[key] || []).map(row => row.materialId)));
    const linked = new Set((rows.catalog_sites || []).filter(link => link.resourceKey === 'materials' &&
      link.siteId === siteId && link.enabled && !link._archived).map(link => link.recordId));
    const visible = local.filter(row => {
      if (!siteId || used.has(row.id) || linked.has(row.id)) return true;
      if (row.id.startsWith('demo-')) return siteId.startsWith('demo-');
      if (/^material-(?:[1-9]|1[0-2])$/.test(row.id)) return ['site-north','site-river'].includes(siteId);
      return true;
    });
    const existing = new Set(visible.map(row => String(row.materialNo).toLowerCase()));
    return visible.concat(catalog.filter(row => !existing.has(String(row.materialNo).toLowerCase())));
  },[catalog,local,allowed,siteId,rows]);
}

export async function resolveStandard(values: Record<string,unknown>, certificate = false) {
  if (!String(values.materialId || '').startsWith('standard-')) return values;
  const row = await post<Row>('/standard-materials', { id: values.materialId });
  return { ...values, materialId: row.id, ...(certificate && row.partId && !values.materialPartId ? {materialPartId:row.partId} : {}),
    ...(certificate && row.typeId && !values.materialTypeId ? {materialTypeId:row.typeId} : {}) };
}
