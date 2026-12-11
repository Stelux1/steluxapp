import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { cutListDataEntries, cutListSourcePath, filterCutListData } from '../shared/cut-list-data.ts';
import { formatLength, lineLengths } from '../shared/cut-list.ts';
import { revisionLabel } from '../shared/cut-list-revisions.ts';
import { compareSpoolNames } from '../shared/spool-catalog.ts';
import type { Row } from '../shared/types.ts';
import { EmptyState } from './components.tsx';
import { useWorkspace } from './context.tsx';

const EMPTY_FILTERS = { projectId: '', isoId: '', spoolId: '' };
const PAGE_SIZE = 50;
const COLUMNS = ['Sub-project', 'ISO', 'Revision', 'Line', 'Spool', 'DIA', 'Material', 'SCH / WT', 'Total length', 'Bevel', 'Extra length', 'Fit 1', 'Fit 2', 'Take-off 1', 'Take-off 2', 'Pastuk length', 'Pieces'];
const text = (value: unknown) => String(value ?? '').trim();
const lengthCell = (value: unknown) => text(value) ? formatLength(Number(value)) : '';
const choices = (records: (Row | undefined)[]) => Array.from(new Map(records.flatMap(row => row ? [[row.id, row] as const] : [])).values());

export function CutListDataPage() {
  const { rows, siteId, canRecord, canReadReport } = useWorkspace();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(0);
  const entries = useMemo(() => cutListDataEntries(rows, siteId), [rows, siteId]);
  const fittings = useMemo(() => new Map((rows.cut_fittings || []).map(row => [row.id, row])), [rows.cut_fittings]);

  if (!canRecord('cut_list') || !canRecord('isometrics') || !canRecord('projects') || !canReadReport('cut-list')) {
    return <EmptyState title="Cut list restricted" description="Your permission profile does not include the Cut List Data page."/>;
  }

  const projects = choices(entries.map(entry => entry.project));
  const inProject = filterCutListData(entries, { ...EMPTY_FILTERS, projectId: filters.projectId });
  const isometrics = choices(inProject.map(entry => entry.iso));
  const inDrawing = filterCutListData(inProject, { ...EMPTY_FILTERS, isoId: filters.isoId });
  const spools = choices(inDrawing.map(entry => entry.spool)).sort((a, b) => compareSpoolNames(a.name, b.name));
  const filtered = filterCutListData(inDrawing, { ...EMPTY_FILTERS, spoolId: filters.spoolId });
  const lastPage = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1);
  const current = Math.min(page, lastPage);
  const offset = current * PAGE_SIZE;
  const update = (next: typeof filters) => { setFilters(next); setPage(0); };

  return <div className="page records-page cut-list-data-page">
    <div className="page-heading"><div><div className="eyebrow">MATERIAL CORE · CUT LIST</div><h1>Cut List Data</h1></div></div>
    <section className="panel" aria-label="Cut List Data">
      <div className="table-toolbar cut-list-data-filters">
        <label className="field"><span>Sub-project</span><select value={filters.projectId} onChange={event => update({ ...EMPTY_FILTERS, projectId: event.target.value })}>
          <option value="">All sub-projects</option>{projects.map(row => <option key={row.id} value={row.id}>{[text(row.internnumber), text(row.description)].filter(Boolean).join(' · ')}</option>)}
        </select></label>
        <label className="field"><span>ISO</span><select value={filters.isoId} onChange={event => update({ ...filters, isoId: event.target.value, spoolId: '' })}>
          <option value="">All isometrics</option>{isometrics.map(row => <option key={row.id} value={row.id}>{text(row.isoNo)}</option>)}
        </select></label>
        <label className="field"><span>Spool</span><select value={filters.spoolId} onChange={event => update({ ...filters, spoolId: event.target.value })}>
          <option value="">All spools</option>{spools.map(row => <option key={row.id} value={row.id}>{text(row.name)}</option>)}
        </select></label>
        {Object.values(filters).some(Boolean) && <button type="button" className="btn" onClick={() => update(EMPTY_FILTERS)}>Clear filters</button>}
      </div>
      {filtered.length ? <>
        <div className="cut-list-table-area"><table className="data-table cut-list-table cut-list-data-table" aria-label="Cut list entries" role="table">
          <thead role="rowgroup"><tr role="row">{COLUMNS.map(column => <th role="columnheader" scope="col" key={column}>{column}</th>)}</tr></thead>
          <tbody role="rowgroup">{filtered.slice(offset, offset + PAGE_SIZE).map(entry => {
            const { line, project, iso, spool, revision } = entry;
            const { takeoffs, length } = lineLengths(line, fittings);
            const fit1 = text(line.fit1Id), fit2 = text(line.fit2Id);
            const cells = [
              text(project.internnumber), <Link className="record-link" to={cutListSourcePath(entry)}>{text(iso.isoNo)}</Link>,
              revisionLabel(revision?.revNo ?? 0), text(line.name), text(spool?.name), text(line.dia), text(line.material),
              text(line.schedule), lengthCell(line.totalLength), lengthCell(line.bevel), lengthCell(line.extraLength),
              text(fittings.get(fit1)?.code), text(fittings.get(fit2)?.code),
              fit1 && formatLength(takeoffs[0]), fit2 && formatLength(takeoffs[1]), formatLength(length), String(line.quantity || 1),
            ];
            return <tr key={line.id} role="row">{cells.map((value, index) => <td key={COLUMNS[index]} role="cell" data-label={COLUMNS[index]}>{value || '—'}</td>)}</tr>;
          })}</tbody>
        </table></div>
        <div className="table-footer"><span role="status">{offset + 1}–{Math.min(offset + PAGE_SIZE, filtered.length)} of {filtered.length} lines</span>
          {lastPage > 0 && <div><button type="button" className="btn small" disabled={!current} onClick={() => setPage(current - 1)}>Previous</button><button type="button" className="btn small" disabled={current >= lastPage} onClick={() => setPage(current + 1)}>Next</button></div>}
        </div>
      </> : <EmptyState title={entries.length ? 'No matching cut list lines' : 'No cut list lines'} description={entries.length ? 'Change or clear the filters to see more lines.' : 'Cut list lines appear here after they are saved on an isometric.'}/>}
    </section>
  </div>;
}
