import type { Row } from './types.ts';
import { SITE_OWNED, inOwnerSite, ownerRows } from './welder-data.ts';

/** Row key that switches a project on for each pilot. Projects without the key (older records) are enabled. */
const PILOT_FLAGS: Record<string, string> = { weld: 'weldPilot', mto: 'mtoPilot' };
export const projectInPilot = (project: Row, pilot?: string) => !pilot || !PILOT_FLAGS[pilot] || project[PILOT_FLAGS[pilot]] !== false;

/** Keep only what hangs off the given projects: isometrics, their weld and material records, and documents. */
function narrowToProjects(rows: Record<string, Row[]>, projectRows: Row[], sites = rows.sites || []): Record<string, Row[]> {
  const scoped: Record<string, Row[]> = { ...rows, projects: projectRows, sites };
  const projects = new Set(projectRows.map(row => row.id));
  scoped.isometrics = (rows.isometrics || []).filter(row => projects.has(String(row.projectId)));
  const isos = new Set(scoped.isometrics.map(row => row.id));
  for (const key of ['welds', 'spools', 'revisions', 'iso_materials', 'calculation_lines', 'cut_list', 'releases', 'flanges', 'visual_reports']) scoped[key] = (rows[key] || []).filter(row => isos.has(String(row.isoId)));
  if (rows.qa_assignments) {
    const siteIds = new Set(sites.map(site => site.id));
    scoped.qa_assignments = rows.qa_assignments.filter(row => siteIds.has(String(row.siteId)) && (!row.projectId || projects.has(String(row.projectId))));
  }
  // A punch item belongs to an isometric of the projects, or to one of the projects itself.
  scoped.punchlists = (rows.punchlists || []).filter(row => row.isoId ? isos.has(String(row.isoId)) : projects.has(String(row.projectId)));
  // Service requests (Request archive) follow their spool or material requirement (scn-SC-D6).
  if (rows.service_requests) { const spools = new Set(scoped.spools.map(row => row.id)), requirements = new Set(scoped.iso_materials.map(row => row.id)); scoped.service_requests = rows.service_requests.filter(row => row.spoolId ? spools.has(String(row.spoolId)) : requirements.has(String(row.requirementId))); }
  const welds = new Set(scoped.welds.map(row => row.id));
  for (const key of ['inspection_requests', 'inspection_results', 'repairs']) scoped[key] = (rows[key] || []).filter(row => welds.has(String(row.weldId)));
  // A legacy system may also be in use by a different site's drawings.
  const assigned = new Set([...scoped.isometrics, ...scoped.spools].map(row => row.testSystemId));
  scoped.test_systems = (rows.test_systems || []).filter(row => assigned.has(row.id) ||
    ((!row.projectId || projects.has(String(row.projectId))) && (!row._ownerSite || sites.some(site => site.id === row._ownerSite))));
  if (rows.test_systems) {
    const systems = new Set(scoped.test_systems.map(row => row.id));
    for (const key of ['hydrotest_requests', 'hydrotest_results']) if (rows[key])
      scoped[key] = rows[key].filter(row => systems.has(String(row.testSystemId)));
  }
  const ids = Object.fromEntries(Object.entries(scoped).map(([key, values]) => [key, new Set(values.map(row => row.id))]));
  scoped.attachments = (rows.attachments || []).filter(row => ids[String(row.entityType)]?.has(String(row.entityId)));
  return scoped;
}

/**
 * Visibility filter of the pilots: a project that is switched off for the current pilot, and everything
 * hanging off it, is left out of the workspace. This is a view of the data, not a security boundary; the
 * server still returns every record the account may read.
 */
export function pilotScope(rows: Record<string, Row[]>, pilot?: string): Record<string, Row[]> {
  const projects = rows.projects || [];
  if (!pilot || projects.every(project => projectInPilot(project, pilot))) return rows;
  return narrowToProjects(rows, projects.filter(project => projectInPilot(project, pilot)));
}

/** Project sites are the main projects; projects are their numbered subprojects. */
export function projectScope(rows: Record<string, Row[]>, siteId: string): Record<string, Row[]> {
  if (!siteId) return rows;
  const scoped = narrowToProjects(rows, (rows.projects || []).filter(row => row.siteId === siteId), (rows.sites || []).filter(row => row.id === siteId));
  // Scope purchases by their source lines first. Merged orders can span projects
  // and have no projectId of their own. Never pull in unrelated sibling lines.
  const projects = new Set(scoped.projects.map(row => row.id));
  const isos = new Set(scoped.isometrics.map(row => row.id));
  const requirements = new Set(scoped.iso_materials.map(row => row.id));
  const own = (row: Row) => row.projectId ? projects.has(String(row.projectId)) : row.siteId === siteId;
  const orders = new Map((rows.orders || []).map(row => [row.id, row]));
  scoped.order_lines = (rows.order_lines || []).filter(line => {
    const order = orders.get(String(line.orderId));
    if (!order || (order.siteId && order.siteId !== siteId)) return false;
    if (line.isoId) return isos.has(String(line.isoId));
    const ids = String(line.requirementIds || line.requirementId || '').split(',').map(id => id.trim()).filter(Boolean);
    return ids.length ? ids.some(id => requirements.has(id)) : own(order);
  });
  const orderIds = new Set(scoped.order_lines.map(line => String(line.orderId)));
  const lineIds = new Set(scoped.order_lines.map(line => line.id));
  scoped.orders = [...orders.values()].filter(order => orderIds.has(order.id) || own(order));
  scoped.receipts = (rows.receipts || []).filter(receipt => receipt.lineId ? lineIds.has(String(receipt.lineId)) : orderIds.has(String(receipt.orderId)));
  scoped.rfqs = (rows.rfqs || []).filter(own);
  const requests = new Set(scoped.rfqs.map(row => row.id));
  scoped.rfq_lines = (rows.rfq_lines || []).filter(line => requests.has(String(line.rfqId)));
  const purchases = new Map(['orders','order_lines','receipts','rfqs','rfq_lines'].map(key => [key, new Set(scoped[key].map(row => row.id))]));
  scoped.attachments = scoped.attachments.filter(file => purchases.get(String(file.entityType))?.has(String(file.entityId)) ?? true);
  // Certificates, welding wires, ITPs, WPS methods and PQRs belong to one main project (older ones follow their links, shared/welder-data.ts `ownerSites`).
  for (const key of Object.keys(SITE_OWNED)) if (rows[key]) { const lists = ownerRows(key, name => rows[name]); scoped[key] = rows[key].filter(row => inOwnerSite(key, row, siteId, lists)); }
  const kept = Object.fromEntries(Object.keys(SITE_OWNED).map(key => [key, new Set((scoped[key] || []).map(row => row.id))]));
  if (scoped.attachments) scoped.attachments = scoped.attachments.filter(row => !kept[String(row.entityType)] || kept[String(row.entityType)].has(String(row.entityId)));
  return scoped;
}
