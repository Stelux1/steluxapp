import { displayLength } from './material-length.ts';
import type { Row } from './types.ts';
import { lislValues } from './lisl.ts';
import { printDate, type LabelValueItem } from './pdf-lisl.ts';
import { currentRevision } from './revisions.ts';
import { inspectionCellState, latestResult, locationField, processField, NDT_ROUNDS, type CellStatus, type InspectionKind } from './inspections.ts';
import { PHASE_LOCATION, RELEASE_PHASES, releaseBatchOf, releaseDocumentNumber, releaseItpLabel, releaseItpOfRecord, signatureTitlesOf, weldPhase, type ReleasePhase, type SignatureTitle } from './releases.ts';
import { punchCounts, punchStatus, withPunchPhases } from './punch.ts';
import { documentTypeOrder, hydrotestDocumentTypes, HYDROTEST_REQUEST_RESOURCE, SPOOL_COLUMNS, isPdfName, spoolFacts, spoolsOfSystem, storedList } from './hydrotest.ts';
import { lineIsoIds, materialIdentity, materialRecord, orderProjectIds } from './materials.ts';
import { momentOf, printMoment } from './mto-procurement.ts';

/**
 * Data side of the operational PDF documents: NDT / NDT Pre / Pre-HT/PWHT requests, the visual inspection report, the
 * Prefab and Field release documents and the hydrotest request. Pure functions over the rows an account may read;
 * `isoIds` is always the set of isometrics visible in the current pilot, and nothing is returned that does not trace back
 * to one of them. Layout lives in `server/pdf/operational-requests.ts` and `operational-release.ts`.
 */
type Rows = Record<string, Row[]>;
export const pdfText = (value: unknown) => String(value ?? '').trim();
const text = pdfText;
const live = (rows: Row[] | undefined | null) => (rows || []).filter(row => !row._archived);
export const naturalCompare = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });
const find = (rows: Rows, key: string, id: unknown) => id ? live(rows[key]).find(row => row.id === id) : undefined;
const unique = (values: string[]) => [...new Set(values.filter(Boolean))];
export const engineerLine = (engineer: Row | undefined) => engineer ? [text(engineer.name), text(engineer.stamp) ? `stamp ${text(engineer.stamp)}` : ''].filter(Boolean).join(' - ') : '';

// ----- weld lines (shared by the request, visual and release documents) ------------------------------------------

export interface WeldLine {
  weld: Row; iso?: Row; weldNo: string; isoNo: string; type: string; diameter: string; wall: string; material: string; wps: string; welder: string; date: string;
}
/** One printed weld: the joined values of the LISL data, as one line of text per column. */
export function weldLine(weld: Row, rows: Rows): WeldLine {
  const values = lislValues(weld, rows), iso = find(rows, 'isometrics', weld.isoId);
  const both = (name: string) => unique([text(values[`${name} 1`]), text(values[`${name} 2`])]).join(' / ');
  const inch = text(values['Diameter (inch)']);
  const welder = [values.Welder, values['Welder 2'], values['Welder 3'], values['Welder 4']].map(value => text(value).split(' | ')[0].trim()).filter(Boolean).join('/');
  return {
    weld, iso, weldNo: text(weld.weldNo), isoNo: text(iso?.isoNo), type: text(values['Weld Type']),
    diameter: weld.lengthMode === 'Length in mm' && weld.dialen ? `${weld.dialen} mm` : text(values['Diameter label']) || (inch ? `${inch}"` : ''),
    wall: both('Wall thickness'), material: both('Material'), wps: text(values['WPS No']), welder, date: printDate(values['Weld date']),
  };
}
export const sortWeldLines = (lines: WeldLine[]) => lines.sort((a, b) => naturalCompare(a.isoNo, b.isoNo) || naturalCompare(a.weldNo, b.weldNo));

export interface ProjectContext { project?: Row; site?: Row; client: string; isometrics: Row[] }
/** The project, main project (site) and client of the first isometric, and the isometrics themselves in number order. */
export function projectContext(rows: Rows, isometrics: Row[]): ProjectContext {
  const sorted = [...isometrics].sort((a, b) => naturalCompare(text(a.isoNo), text(b.isoNo)));
  const project = find(rows, 'projects', sorted[0]?.projectId), site = find(rows, 'sites', project?.siteId);
  return { project, site, client: text(find(rows, 'companies', project?.companyId)?.name), isometrics: sorted };
}
/** Project block of a header: client, project numbers, description and the isometric(s). */
export function projectItems(context: ProjectContext, rows: Rows): LabelValueItem[] {
  const { project, client, isometrics } = context;
  const isoText = isometrics.length === 1 ? `${text(isometrics[0].isoNo)}${currentRevision(rows, isometrics[0].id) ? ` Rev. ${currentRevision(rows, isometrics[0].id)}` : ''}` : isometrics.length ? `${isometrics.length} isometrics` : '';
  return [
    { label: 'Client', value: client }, { label: 'Intern prj. no.', value: text(project?.internnumber) },
    { label: 'Extern prj. no.', value: text(project?.externnumber) }, { label: 'Project description', value: text(project?.description) },
    { label: isometrics.length > 1 ? 'Isometrics' : 'Iso number', value: isoText },
  ];
}

// ----- NDT / NDT Pre / Pre-HT/PWHT request ---------------------------------------------------------------------------

export type RequestDocumentKind = 'ndt-request' | 'ndt-pre-request' | 'pwht-request';
export const REQUEST_DOCUMENTS: Record<RequestDocumentKind, { title: string; types: string[]; pre: boolean; pwht: boolean }> = {
  'ndt-request': { title: 'NDT request', types: ['NDT'], pre: false, pwht: false },
  'ndt-pre-request': { title: 'NDT Pre request', types: ['NDT PRE'], pre: true, pwht: false },
  'pwht-request': { title: 'Pre-HT / PWHT request', types: ['PRE-HT', 'PWHT'], pre: false, pwht: true },
};
export const REQUEST_NOTE_LIMIT = 2000;
export interface RequestDocumentOptions {
  /** NDT process ids to include; null keeps every requested process. */
  processIds: string[] | null;
  /** A note given for this print; null keeps the notes stored with the requests. */
  note: string | null;
  /** Add the list of the isometrics the request covers. */
  isometrics: boolean;
}
const flag = (value: string | undefined, fallback: boolean) => value === undefined || value === '' ? fallback : ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
/** Options from the query: `processes` (comma separated ids), `note`, `isometrics=1|0`. Returns the first problem as `error`. */
export function requestDocumentOptions(query: Record<string, string>): { options: RequestDocumentOptions; error?: string } {
  const note = query.note === undefined ? null : text(query.note);
  const processIds = query.processes === undefined ? null : unique(query.processes.split(',').map(text));
  return { options: { processIds, note: note === '' ? null : note, isometrics: flag(query.isometrics, false) }, ...(note !== null && note.length > REQUEST_NOTE_LIMIT ? { error: `The note can have at most ${REQUEST_NOTE_LIMIT} characters.` } : {}) };
}

export interface RequestDocumentModel {
  kind: RequestDocumentKind; title: string; requestNo: string; date: string; location: string;
  /** The processes printed (after the process option). */
  processes: string[]; note: string;
  requests: Row[]; lines: WeldLine[]; context: ProjectContext; options: RequestDocumentOptions;
}
/**
 * A request document: all requests of the document's types that share the request number (one per weld; a mass request
 * is one number over several welds), limited to welds of visible isometrics. Null when there is none.
 * Processes: the request's own process and process list, plus the weld's process of every round (NDT), or the PWHT process.
 */
export function requestDocumentModel(kind: RequestDocumentKind, rows: Rows, requestNo: string, isoIds: Set<string>, options: RequestDocumentOptions): RequestDocumentModel | null {
  const definition = REQUEST_DOCUMENTS[kind], number = text(requestNo);
  if (!number) return null;
  const welds = new Map(live(rows.welds).filter(weld => isoIds.has(text(weld.isoId))).map(weld => [weld.id, weld]));
  const requests = live(rows.inspection_requests).filter(row => definition.types.includes(text(row.type)) && text(row.number) === number && row.status !== 'Cancelled' && welds.has(text(row.weldId)));
  if (!requests.length) return null;
  const lines = sortWeldLines(requests.map(row => weldLine(welds.get(text(row.weldId))!, rows)).filter((line, index, all) => all.findIndex(other => other.weld.id === line.weld.id) === index));
  const names = (key: string) => new Map(live(rows[key]).map(row => [row.id, text(row.name)]));
  const ndtProcesses = names('ndt_processes'), pwhtProcesses = names('pwht_processes');
  const idByName = new Map(live(rows.ndt_processes).map(row => [text(row.name).toLowerCase(), row.id]));
  let processes: { id: string; name: string }[];
  if (definition.pwht) processes = unique(requests.map(row => text(row.pwhtProcessId))).map(id => ({ id, name: pwhtProcesses.get(id) || '' })).filter(item => item.name);
  else {
    const ids = unique(requests.flatMap(row => [text(row.processId), ...text(row.processes).split(',').map(name => text(idByName.get(text(name).toLowerCase()) ?? ''))]).concat(lines.flatMap(line => NDT_ROUNDS.map(round => text(line.weld[processField(definition.pre, round.index)])))));
    processes = ids.map(id => ({ id, name: ndtProcesses.get(id) || '' })).filter(item => item.name);
    // A process named only in the request's text list (no catalog id) still prints.
    for (const name of unique(requests.flatMap(row => text(row.processes).split(',').map(text)))) if (!idByName.has(name.toLowerCase()) && !processes.some(item => item.name === name)) processes.push({ id: '', name });
  }
  if (options.processIds) processes = processes.filter(item => options.processIds!.includes(item.id));
  const locations = definition.pwht ? names('pwht_locations') : names('ndt_locations');
  const location = unique(requests.map(row => text(definition.pwht ? row.pwhtLocationId : row.locationId)).concat(definition.pwht ? [] : lines.map(line => text(line.weld[locationField(definition.pre)])))).map(id => locations.get(id) || '').filter(Boolean).join(', ');
  const date = requests.map(row => text(row.date).slice(0, 10)).filter(Boolean).sort()[0] || '';
  const note = options.note ?? unique(requests.map(row => text(row.note))).join('\n');
  const isometrics = unique(lines.map(line => text(line.iso?.id))).map(id => find(rows, 'isometrics', id)!).filter(Boolean);
  return { kind, title: definition.title, requestNo: number, date, location, processes: processes.map(item => item.name), note, requests, lines, context: projectContext(rows, isometrics), options };
}
/** Header box of a request document, in row order for three columns. */
export function requestBoxItems(model: RequestDocumentModel): LabelValueItem[] {
  const pwht = REQUEST_DOCUMENTS[model.kind].pwht;
  return [
    { label: 'Request no.', value: model.requestNo }, { label: 'Request date', value: printDate(model.date) }, { label: 'Welds', value: String(model.lines.length) },
    { label: pwht ? 'PWHT location' : 'NDT location', value: model.location }, { label: pwht ? 'PWHT process' : 'Processes', value: model.processes.join(', ') },
    { label: 'Types', value: unique(model.requests.map(row => text(row.type))).join(', ') },
  ];
}
export const REQUEST_COLUMNS = ['Weld no.', 'Type', 'Dia.', 'Wall thk.', 'Material', 'WPS', 'Welder', 'Weld date'];
/** Table cells of a request: the isometric number leads when the request covers several isometrics. */
export const requestRowCells = (line: WeldLine, withIso: boolean) => [...(withIso ? [line.isoNo] : []), line.weldNo, line.type, line.diameter, line.wall, line.material, line.wps, line.welder, line.date];

// ----- visual inspection report ------------------------------------------------------------------------------------------

export interface VisualReportModel {
  reportNo: string; itp: string; activityNo: string; customNo: string; date: string; engineer?: Row; /** The VI results of the report (their recording account decides the signature). */ resultIds: string[]; lines: (WeldLine & { accepted: boolean; notApplicable: boolean; result: string })[];
  context: ProjectContext; /** VT document fields of the main project that are filled in. */ vtFields: LabelValueItem[];
}
/** The VT document settings of a main project that every visual inspection report prints (one report version; the earlier VT type 2 settings stay stored but are not printed). */
export const VT_SETTINGS: [string, string][] = [['vtDocNo', 'VT Doc.No. & Rev.No.'], ['vtProcedureNo', 'VT Procedure No.']];
/** The visual inspection report of one report number: its results on welds of visible isometrics, newest result per weld. */
export function visualReportModel(rows: Rows, reportNo: string, isoIds: Set<string>): VisualReportModel | null {
  const number = text(reportNo);
  if (!number) return null;
  const welds = new Map(live(rows.welds).filter(weld => isoIds.has(text(weld.isoId))).map(weld => [weld.id, weld]));
  const results = live(rows.inspection_results).filter(row => row.type === 'VI' && text(row.reportNo) === number && welds.has(text(row.weldId)));
  // A generated VT report lists its welds before any result is marked (the report row carries them).
  const generated = live(rows.visual_reports).find(row => text(row.number) === number && welds.has(text(text(row.weldIds).split(',')[0])));
  if (!results.length && !generated) return null;
  const oldest = [...results].sort((a, b) => text(a.date).localeCompare(text(b.date)) || a._createdAt.localeCompare(b._createdAt) || a.id.localeCompare(b.id))[0] ?? { ...generated!, date: generated!.date };
  const newest = (weldId: string) => results.filter(row => row.weldId === weldId).sort((a, b) => text(b.date).localeCompare(text(a.date)) || b._createdAt.localeCompare(a._createdAt) || b.id.localeCompare(a.id))[0];
  const lines = sortWeldLines(unique([...results.map(row => text(row.weldId)), ...(generated ? text(generated.weldIds).split(',').filter(id => welds.has(id)) : [])]).map(id => ({ ...weldLine(welds.get(id)!, rows), result: text(newest(id)?.result) })).map(line => ({ ...line, accepted: line.result === 'Accepted', notApplicable: line.result === 'Not applicable' }))) as VisualReportModel['lines'];
  const context = projectContext(rows, unique(lines.map(line => text(line.iso?.id))).map(id => find(rows, 'isometrics', id)!).filter(Boolean));
  const vtFields = VT_SETTINGS.map(([name, label]) => ({ label, value: text(context.site?.[name]) })).filter(item => item.value);
  return { reportNo: number, itp: text(oldest.itp), activityNo: text(oldest.activityNo), customNo: text(oldest.customNo), date: text(oldest.date).slice(0, 10), engineer: find(rows, 'qa_engineers', oldest.engineerId), resultIds: results.map(row => row.id), lines, context, vtFields };
}
export const VISUAL_COLUMNS: (string | string[])[] = ['Weld no.', 'Type', 'Dia.', 'Wall thk.', 'Material', 'WPS', 'Welder', 'Weld date', 'Accepted', ['Not', 'applicable']];
export const visualRowCells = (line: VisualReportModel['lines'][number], withIso: boolean) => [...(withIso ? [line.isoNo] : []), line.weldNo, line.type, line.diameter, line.wall, line.material, line.wps, line.welder, line.date, line.accepted ? 'X' : '', line.notApplicable ? 'X' : ''];

/**
 * UNVERIFIED. The QA/QC engineer record has no link to a user account, so the engineer's signature is found by the
 * user whose e-mail address matches (else whose name matches). Returns that user's id, or '' when there is none.
 * The report prints that signature only when this user also recorded every result of the report (`visualSignerId`).
 */
/**
 * The account whose signature the visual report may print: the engineer's account (`engineerSignerId`), and only when
 * that account recorded every result of the report (`recordedBy` gives the account of a result's latest write).
 * Otherwise '' and the report prints the engineer's name over an empty signature line.
 */
export function visualSignerId(engineer: Row | undefined, users: Row[], resultIds: string[], recordedBy: (resultId: string) => string): string {
  const signer = engineerSignerId(engineer, users);
  return signer && resultIds.length && resultIds.every(id => recordedBy(id) === signer) ? signer : '';
}
export function engineerSignerId(engineer: Row | undefined, users: Row[]): string {
  if (!engineer) return '';
  const email = text(engineer.email).toLowerCase(), name = text(engineer.name).toLowerCase();
  const match = (email && users.find(user => text(user.email).toLowerCase() === email)) || (name && users.find(user => text(user.name).toLowerCase() === name));
  return match ? match.id : '';
}

// ----- Prefab / Field release document ------------------------------------------------------------------------------------

const STATE_LABELS: Record<CellStatus, string> = { 'not-required': 'Not required', open: 'Open', requested: 'Requested', accepted: 'Accepted', rejected: 'Not accepted', reweld: 'Not accepted (ReWeld)', 'not-applicable': 'Not applicable', 'on-report': 'On report' };
/** Final state of a weld for one inspection column: the state word, and the report number of the newest result. */
export function weldInspectionState(weld: Row, kind: InspectionKind, rows: Rows): [string, string] {
  const state = inspectionCellState(weld, kind, { results: rows.inspection_results, requests: rows.inspection_requests, attachments: rows.attachments, welds: rows.welds, reports: rows.visual_reports, processes: rows.ndt_processes });
  const types = kind === 'PWHT' ? ['PWHT', 'PRE-HT'] : [kind];
  const report = types.map(type => latestResult(rows.inspection_results, weld.id, type)).filter(Boolean).map(result => text(result!.reportNo)).filter(Boolean).join(', ');
  return [STATE_LABELS[state.status], report];
}
export interface PunchSummaryLine { label: string; open: number; finished: number }
export interface PunchSummary { lines: PunchSummaryLine[]; overdue: number; blocking: number; passed: number; removed: number }
/** Punch summary of one isometric: open and finished by type, overdue, blocking (open A / B), passed and removed. */
export function punchSummary(items: Row[], today?: string): PunchSummary {
  const counts = punchCounts(items, today), mine = live(withPunchPhases(items));
  return {
    lines: [{ label: 'Pre-punch', open: counts.prePunchOpen, finished: counts.prePunchFinished }, { label: 'Punch', open: counts.punchOpen, finished: counts.punchFinished }],
    overdue: counts.overdue, blocking: counts.blocking, passed: mine.filter(row => punchStatus(row) === 'Passed').length, removed: mine.filter(row => punchStatus(row) === 'Removed').length,
  };
}
/** One row of the release note: an isometric of the batch. */
export interface ReleaseNoteLine { iso: Row; itp: string; spools: string; systemMedium: string; docNo: string; revision: string }
export interface ReleaseDocumentModel {
  /** The release record the document was asked for (any record of the batch). */
  release: Row; type: ReleasePhase;
  /** The first isometric of the batch the account may see. */
  iso: Row; context: ProjectContext; docNo: string; revision: string; engineer?: Row;
  reportNo: string; itp: string; itpLabel: string; lines: ReleaseNoteLine[]; reopened: boolean;
}
/**
 * The release note of one release document: every isometric released together (the release records of the phase that share
 * their release number and report number) as one row, for the ITP of the document. Rows are the isometrics the account
 * may see. The document number of a row is the one stored on its release when it was made (main project's prefix and
 * drawing-number rule); an older release without it takes the current Document settings. Null when the release is
 * unknown, not Prefab or Field, or none of its isometrics is visible.
 */
export function releaseDocumentModel(rows: Rows, releaseId: string, isoIds: Set<string>, _today?: string): ReleaseDocumentModel | null {
  const release = live(rows.releases).find(row => row.id === releaseId);
  if (!release || !(RELEASE_PHASES as readonly string[]).includes(text(release.type)) || !isoIds.has(text(release.isoId))) return null;
  const type = release.type as ReleasePhase;
  const batch = releaseBatchOf(rows.releases, release).filter(row => isoIds.has(text(row.isoId)));
  const entries = batch.map(row => ({ row, iso: find(rows, 'isometrics', row.isoId) })).filter((entry): entry is { row: Row; iso: Row } => Boolean(entry.iso));
  const first = entries.find(entry => entry.row.id === release.id) ?? entries[0];
  if (!first) return null;
  const context = projectContext(rows, entries.map(entry => entry.iso));
  const itp = releaseItpOfRecord(release, first.iso), itpLabel = releaseItpLabel(itp, rows.itps, rows.attachments, text(release.itpRev));
  const systems = new Map(live(rows.test_systems).map(row => [row.id, row]));
  const lines = entries.map(({ row, iso }): ReleaseNoteLine => ({
    iso, itp: itpLabel, spools: live(rows.spools).filter(spool => spool.isoId === iso.id).map(spool => text(spool.name)).filter(Boolean).sort(naturalCompare).join(', '),
    systemMedium: [text(systems.get(String(iso.testSystemId))?.name), text(iso.testMedium)].filter(Boolean).join(' / '),
    docNo: text(row.docNo) || releaseDocumentNumber(context.site, iso), revision: currentRevision(rows, iso.id),
  })).sort((a, b) => naturalCompare(text(a.iso.isoNo), text(b.iso.isoNo)));
  return {
    release, type, iso: first.iso, context, docNo: text(first.row.docNo) || releaseDocumentNumber(context.site, first.iso), revision: currentRevision(rows, first.iso.id),
    engineer: find(rows, 'qa_engineers', release.engineerId), reportNo: text(release.reportNo), itp, itpLabel, lines, reopened: release.status === 'Reopened',
  };
}
export const RELEASE_COLUMNS = ['ITP number', 'Spools', 'System / Medium', 'Doc. Number / Drg. Number', 'Rev.'];
export const releaseRowCells = (line: ReleaseNoteLine) => [line.itp, line.spools, line.systemMedium, line.docNo, line.revision];
/** Titles of the three signature boxes of the release note (reference manual: contractor / supplier QA/QC, client, notified body). */
export const RELEASE_SIGNATURES = ['Contractor / Supplier QA/QC', 'Client', 'Notified body (NoBo)'];

// ----- hydrotest release (Pressure Test Plan) -------------------------------------------------------------------------------

export interface HydrotestDocumentModel {
  request: Row; testSystem?: Row; context: ProjectContext; engineer?: Row;
  /** The fields of the hydrotest release dialog in its order and wording (Note apart). */
  items: LabelValueItem[]; note: string;
  /** The spools of the test system (those stored with the release, else its current ones) of isometrics visible in this pilot. */
  spools: string[][];
  /** The test system's isometrics (empty unless "Include isometric(s)"). */
  isometrics: Row[]; includeIsometrics: boolean; plan: string;
  /** The six signature titles of the main project's Document settings that are filled in. */
  signatureTitles: SignatureTitle[];
  /** Custom documents of the test system of the ticked types (PDF), appended to the plan in the order of the types. */
  documents: Row[];
}
/**
 * The Pressure Test Plan of one hydrotest release: every field of the dialog in its order and wording, the spools of the
 * test system, its isometrics when included, the signature titles of the main project and the ticked custom documents.
 * `requestKey` is an id or a record number. Null when the release is unknown, or when its test system holds isometrics and
 * none of them is visible in this pilot (or, without isometrics, when its project is not enabled in the pilot: `projectIds`).
 */
export function hydrotestDocumentModel(rows: Rows, requestKey: string, isoIds: Set<string>, include: boolean | null = null, projectIds: Set<string> | null = null): HydrotestDocumentModel | null {
  const request = live(rows.hydrotest_requests).find(row => row.id === requestKey || (text(requestKey) && text(row.recordNo) === text(requestKey)));
  if (!request) return null;
  const systemId = text(request.testSystemId), testSystem = find(rows, 'test_systems', systemId);
  const stored = storedList(request.spoolIds);
  const isoById = new Map(live(rows.isometrics).map(iso => [iso.id, iso]));
  const entries = stored.length
    ? live(rows.spools).filter(spool => stored.includes(spool.id)).map(spool => ({ spool, iso: isoById.get(text(spool.isoId)) }))
    : spoolsOfSystem(systemId, rows);
  const withSpools = new Set(live(rows.spools).map(spool => text(spool.isoId)));
  // Isometrics of the system: those of its spools, and (without spools) those that name the system themselves.
  const systemIsos = [...new Map([...entries.flatMap(entry => entry.iso ? [entry.iso] : []), ...live(rows.isometrics).filter(iso => systemId && !withSpools.has(iso.id) && text(iso.testSystemId) === systemId)].map(iso => [iso.id, iso])).values()];
  const visible = systemIsos.filter(iso => isoIds.has(iso.id));
  if (systemIsos.length && !visible.length) return null;
  if (!systemIsos.length && projectIds && testSystem?.projectId && !projectIds.has(text(testSystem.projectId))) return null;
  const engineer = find(rows, 'qa_engineers', request.engineerId);
  const includeIsometrics = include ?? request.includeIsometrics === true;
  const context = projectContext(rows, visible);
  const project = context.project ?? find(rows, 'projects', testSystem?.projectId);
  const site = context.site ?? find(rows, 'sites', project?.siteId);
  const value = (name: string): string => {
    const field = HYDROTEST_REQUEST_RESOURCE.fields.find(item => item.name === name)!, raw = request[name];
    if (name === 'engineerId') return engineerLine(engineer);
    if (field.type === 'date') return printDate(raw);
    return text(raw);
  };
  const items = [{ label: 'Test system', value: text(testSystem?.name) }, ...HYDROTEST_REQUEST_RESOURCE.fields.filter(field => !field.hidden && !['note', 'includeIsometrics'].includes(field.name)).map(field => ({ label: field.label, value: value(field.name) }))];
  const visibleIds = new Set(visible.map(iso => iso.id));
  const spools = entries.filter(entry => entry.iso && visibleIds.has(entry.iso.id))
    .sort((a, b) => naturalCompare(text(a.iso?.isoNo), text(b.iso?.isoNo)) || naturalCompare(text(a.spool.name), text(b.spool.name)))
    .map(entry => spoolFacts(entry.spool, entry.iso, find(rows, 'projects', entry.iso?.projectId)));
  const types = storedList(request.includeDocuments);
  const typeOrder = [...hydrotestDocumentTypes(), ...types];
  const documents = live(rows.attachments).filter(file => file.entityType === 'test_systems' && file.entityId === systemId && types.includes(text(file.documentType)) && isPdfName(file.name))
    .sort((a, b) => documentTypeOrder(typeOrder, a.documentType) - documentTypeOrder(typeOrder, b.documentType) || String(a._createdAt).localeCompare(String(b._createdAt)));
  return {
    request, testSystem, context: { ...context, project, site, client: context.client || text(find(rows, 'companies', project?.companyId)?.name) }, engineer, items, note: text(request.note), spools,
    isometrics: includeIsometrics ? visible.sort((a, b) => naturalCompare(text(a.isoNo), text(b.isoNo))) : [], includeIsometrics, plan: text(site?.hydrotestPlan), signatureTitles: signatureTitlesOf(site), documents,
  };
}
export const HYDROTEST_SPOOL_COLUMNS = SPOOL_COLUMNS.slice(0, 7);
export const HYDROTEST_ISO_COLUMNS = ['ISO number', 'Rev.', 'Drawing no.', 'Piping class', 'Test pressure', 'Test medium'];
export const hydrotestIsoCells = (iso: Row, rows: Rows) => [text(iso.isoNo), currentRevision(rows, iso.id), text(iso.drawingNo), text(iso.pipingClass), text(iso.testPressure), text(iso.testMedium)];
/** The signature boxes of the Pressure Test Plan: the six titles of the Document settings, or our three when none is set. */
export function pressureTestSignatures(model: HydrotestDocumentModel): string[] {
  return model.signatureTitles.length ? model.signatureTitles.map(entry => entry.title) : [`QA/QC engineer${model.engineer ? ` - ${text(model.engineer.name)}` : ''}`, 'Client representative', 'Witness'];
}

// ----- Order materials (the order document of MTO Pilot) ----------------------------------------------------------------------

export const ORDER_COLUMNS = ['Material group', 'Article No', 'Material No', 'DIA', 'LBS/SCH', 'Piping class', 'Description', 'Quantity', 'UOM'];
export interface OrderDocumentModel {
  order: Row; number: string; date: string; site?: Row;
  /** The left block of the document: Home location (the main project), Address, Phone, Order number. */
  items: LabelValueItem[];
  /** One line per material (lines of an older order made per requirement are merged here too), sorted by Material group. */
  lines: string[][];
}
const quantityText = (value: number) => String(Math.round(value * 1e6) / 1e6);
/**
 * The order document "Order materials" of one order, when the order belongs to a project enabled in the pilot
 * (`projectIds`, through its project or its lines' isometrics). Null otherwise. Piping class: of the isometrics the line
 * was ordered for.
 */
/** The Phone line of a main project on an order / RFQ: only when one is stored (the main project form no longer has the field, client change list 22.11.2026). */
const sitePhone = (site: Row | undefined | null): LabelValueItem[] => text(site?.phone) ? [{ label: 'Phone', value: text(site?.phone) }] : [];
export function orderDocumentModel(rows: Rows, orderId: string, projectIds: Set<string>): OrderDocumentModel | null {
  const order = find(rows, 'orders', orderId);
  if (!order || !orderProjectIds(rows, order.id).some(id => projectIds.has(id))) return null;
  const projects = orderProjectIds(rows, order.id).map(id => find(rows, 'projects', id)).filter(Boolean) as Row[];
  const site = find(rows, 'sites', projects[0]?.siteId);
  const groups = new Map<string, { material: Row | undefined; line: Row; quantity: number; isoIds: Set<string> }>();
  for (const line of live(rows.order_lines).filter(row => row.orderId === order.id)) {
    const identity = materialIdentity(line), group = groups.get(identity) ?? { material: materialRecord(rows, line), line, quantity: 0, isoIds: new Set<string>() };
    group.quantity += Number(line.quantity) || 0;
    for (const isoId of lineIsoIds(rows, line)) group.isoIds.add(isoId);
    groups.set(identity, group);
  }
  const lines = [...groups.values()].map(({ material, line, quantity, isoIds }) => [
    text(material?.materialGroup), text(material?.articleNo), text(line.materialNo) || text(material?.materialNo), text(line.dia || material?.dia), text(line.lbs || material?.lbs),
    unique([...isoIds].map(id => text(find(rows, 'isometrics', id)?.pipingClass))).join(', '), text(line.description || material?.description), displayLength(quantity, line.uom || material?.uom, quantityText(quantity)), text(line.uom || material?.uom),
  ]).sort((a, b) => naturalCompare(a[0], b[0]) || naturalCompare(a[2], b[2]));
  const address = [text(site?.address), [text(site?.zip), text(site?.residence)].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const number = text(order.number);
  return { order, number, date: printMoment(momentOf(order.date, order.orderedAt), true), site, items: [{ label: 'Home location', value: text(site?.name) }, { label: 'Address', value: address }, ...sitePhone(site), { label: 'Order number', value: number }], lines };
}

// ----- Request for Quotation (MTO Pilot) --------------------------------------------------------------------------------------

/** The last three columns are left empty: the supplier fills in the price, the availability and the delivery time. */
export const RFQ_COLUMNS = ['Material group', 'Article No', 'Material No', 'DIA', 'LBS/SCH', 'Piping class', 'Description', 'Quantity', 'UOM', 'Unit price', 'Availability', 'Delivery time'];
export interface RfqDocumentModel {
  rfq: Row; number: string; date: string; site?: Row; supplier?: Row; requiredBy: string; note: string;
  /** The left block of the document: Home location (the main project), Address, Phone, Request number, Supplier. */
  items: LabelValueItem[];
  lines: string[][];
}
/**
 * The document "Request for Quotation" of one request, when its main project has a project enabled in the pilot (`projectIds`). Null otherwise.
 * One line per material with the quantity asked for; the supplier's columns stay empty.
 */
export function rfqDocumentModel(rows: Rows, rfqId: string, projectIds: Set<string>): RfqDocumentModel | null {
  const rfq = find(rows, 'rfqs', rfqId);
  if (!rfq) return null;
  if (!live(rows.projects).some(project => project.siteId === rfq.siteId && projectIds.has(project.id))) return null;
  const site = find(rows, 'sites', rfq.siteId), supplier = find(rows, 'suppliers', rfq.supplierId);
  const lines = live(rows.rfq_lines).filter(line => line.rfqId === rfq.id).map(line => {
    const material = materialRecord(rows, line);
    return [
      text(material?.materialGroup), text(material?.articleNo), text(line.materialNo) || text(material?.materialNo), text(line.dia || material?.dia), text(line.lbs || material?.lbs),
      text(line.pipingClass), text(line.description || material?.description), displayLength(line.quantity, line.uom || material?.uom, quantityText(Number(line.quantity) || 0)), text(line.uom || material?.uom), '', '', '',
    ];
  }).sort((a, b) => naturalCompare(a[0], b[0]) || naturalCompare(a[2], b[2]));
  const address = [text(site?.address), [text(site?.zip), text(site?.residence)].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const number = text(rfq.number);
  const requiredBy = /^\d{4}-\d{2}-\d{2}$/.test(text(rfq.requiredBy)) ? printMoment({ date: text(rfq.requiredBy), time: '' }) : '';
  const items: LabelValueItem[] = [{ label: 'Home location', value: text(site?.name) }, { label: 'Address', value: address }, ...sitePhone(site), { label: 'Request number', value: number }, { label: 'Supplier', value: text(supplier?.name) || 'Not chosen' }];
  if (requiredBy) items.push({ label: 'Quote needed by', value: requiredBy });
  return { rfq, number, date: printMoment(momentOf(rfq.date, rfq.issuedAt), true), site, supplier, requiredBy, note: text(rfq.note), items, lines };
}
