import { sortLines } from './cut-list.ts';
import { lineRevisionId } from './cut-list-revisions.ts';
import { projectInPilot } from './project-scope.ts';
import type { Row } from './types.ts';

export interface CutListDataEntry {
  line: Row;
  project: Row;
  iso: Row;
  spool?: Row;
  revision?: Row;
}

export interface CutListDataFilters {
  projectId: string;
  isoId: string;
  spoolId?: string;
  section?: string;
}

const active = (rows?: Row[]) => (rows || []).filter(row => !row._archived);

export function cutListDataEntries(rows: Record<string, Row[]>, siteId: string): CutListDataEntry[] {
  if (!siteId) return [];
  const projects = new Map(active(rows.projects).filter(project => project.siteId === siteId && projectInPilot(project, 'mto')).map(project => [project.id, project]));
  const isometrics = new Map(active(rows.isometrics).map(iso => [iso.id, iso]));
  const spools = new Map(active(rows.spools).map(spool => [spool.id, spool]));
  const revisions = active(rows.cut_list_revisions);
  const revisionsById = new Map(revisions.map(revision => [revision.id, revision]));
  const entries = sortLines(active(rows.cut_list)).flatMap(line => {
    const iso = isometrics.get(String(line.isoId));
    const project = iso && projects.get(String(iso.projectId));
    if (!iso || !project) return [];
    const spool = spools.get(String(line.spoolId));
    const revision = revisionsById.get(lineRevisionId(line, revisions));
    return [{ line, project, iso, spool: spool?.isoId === iso.id ? spool : undefined, revision: revision?.isoId === iso.id ? revision : undefined }];
  });
  return entries.sort((a, b) => byNumber(a.project.internnumber, b.project.internnumber)
    || byNumber(a.iso.isoNo, b.iso.isoNo) || Number(b.revision?.revNo ?? 0) - Number(a.revision?.revNo ?? 0));
}

const byNumber = (a: unknown, b: unknown) => String(a ?? '').localeCompare(String(b ?? ''), 'en', { numeric: true });

export const sectionName = (entry: CutListDataEntry) => String(entry.line.spoolSection || entry.spool?.name || '').trim();

export function filterCutListData(entries: CutListDataEntry[], { projectId, isoId, spoolId, section }: CutListDataFilters) {
  return entries.filter(entry => (!projectId || entry.project.id === projectId)
    && (!isoId || entry.iso.id === isoId) && (!spoolId || entry.spool?.id === spoolId)
    && (!section || sectionName(entry) === section));
}

export function cutListSourcePath(entry: CutListDataEntry) {
  const query = new URLSearchParams({ tab: 'cut-list' });
  if (entry.revision) query.set('cutRevision', entry.revision.id);
  return `/workspace/isometrics/${encodeURIComponent(entry.iso.id)}?${query}`;
}
