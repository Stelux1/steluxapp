import { CUT_LIST_DATA_PATH } from './cut-list.ts';
import { RESOURCE_MAP } from './resources.ts';
import { PILOT_KEYS, splitPilotPath, type PilotKey } from './release.ts';
import type { Module, User } from './types.ts';
import { MANAGER_PATH } from './inspections.ts';
import { FITTERS_PATH } from './welder-data.ts';
import { NDT_BATCH_AREA, NDT_BATCH_PATH, NDT_BATCH_TITLE } from './ndt-batch.ts';

export { PILOT_KEYS, splitPilotPath, type PilotKey };

/**
 * One menu entry. `resource` points at an existing resource page (its path comes from `resourcePath()`);
 * `path` points at an existing page directly. An entry is shown only when its page is delivered and the
 * account may read every listed resource and at least one listed report.
 */
export interface PilotItem {
  label: string;
  resource?: string;
  path?: string;
  resources?: string[];
  reports?: string[];
  /** A control rather than a page: the change-password dialog. */
  action?: 'password';
  /** Page area (shared/permissions.ts PAGE_SCOPES) whose Show the item also needs, e.g. the Weld dashboard 35. */
  area?: string;
}
/** Icon of a menu group, drawn by the client (`client/pilot.tsx`); it stands for the group when the menu is collapsed to icons. */
export type PilotGroupIcon = 'start' | 'welders' | 'weld' | 'material' | 'ndt' | 'welding' | 'releases' | 'materials' | 'orders' | 'projects' | 'logistics' | 'calculations' | 'system';
export interface PilotGroup { title: string; icon: PilotGroupIcon; items: PilotItem[]; sections?: { title: string; items: PilotItem[] }[]; }
export interface Pilot { key: PilotKey; title: string; module: Module; color: string; description: string; dashboard: PilotItem; groups: PilotGroup[]; }

const r = (label: string, resource: string): PilotItem => ({ label, resource });
const p = (label: string, path: string, need: Pick<PilotItem, 'resources' | 'reports' | 'area'> = {}): PilotItem => ({ label, path, ...need });
const PASSWORD: PilotItem = { label: 'Change password', action: 'password' };
const DASHBOARD = p('Dashboard', '/dashboard');
const MAIN_PROJECTS = p('Main Projects', '/workspace/main-projects', { resources: ['sites'] });
const START: PilotGroup = { title: 'Start', icon: 'start', items: [MAIN_PROJECTS] };
const CUT_LIST_STANDARDS = r('Cut list standards', 'cut_fittings');
const CUT_LIST_DATA = p('Data', CUT_LIST_DATA_PATH, { resources: ['cut_list', 'isometrics', 'projects'], reports: ['cut-list'] });
/** Iso overview: every isometric of every sub-project of the current main project, with filters and mass edit. */
export const ISO_OVERVIEW_PATH = '/workspace/iso-overview';
const ISO_OVERVIEW = p('ISO Overview', ISO_OVERVIEW_PATH, { resources: ['sites', 'projects', 'isometrics'] });
/** Weld Pilot page areas (weld__system__profiles.txt): Dahsboard - WeldPilot 35, Iso Overview 92. */
const WELD_DASHBOARD: PilotItem = { ...DASHBOARD, area: '35' };
const WELD_ISO_OVERVIEW: PilotItem = { ...ISO_OVERVIEW, area: '92' };

/**
 * Core colours (client colour revision 20.11.2026): Weld Core red, Material Core orange. The sidebar, the selector cards and
 * the isometric header cards take them from the pilot; the module colours of the other profiles stay as they are.
 */
export const WELD_CORE_COLOR = '#e11d2e';
export const MATERIAL_CORE_COLOR = '#f07a1a';

const section = (title: string, ...items: PilotItem[]) => ({ title, items });
const grouped = (title: string, icon: PilotGroupIcon, ...sections: NonNullable<PilotGroup['sections']>): PilotGroup =>
  ({ title, icon, sections, items: sections.flatMap(group => group.items) });

/** Core menus in display order, with related pages collected under manually opened sections. */
export const PILOTS: Pilot[] = [
  { key: 'weld', title: 'Weld Core', module: 'welding', color: WELD_CORE_COLOR, description: 'Welds, inspections and releases for every isometric.', dashboard: WELD_DASHBOARD, groups: [
    START,
    grouped('Welder data', 'welders',
      section('Personnel & Certificates', r('Welders', 'welders'), p('Fitters', FITTERS_PATH, { resources: ['welders'] }), r('Certificates', 'certificate_types'))),
    grouped('Technical Library', 'weld',
      section('Documents', r('PQR', 'pqr'), r('WPS', 'wps'), r('ITPs', 'itps')),
      section('Reference Lists', r('Weld Types', 'weld_types'), r('Coatings', 'coatings'), r('Welding Wires', 'welding_wires'), r('Weld Processes', 'weld_processes'))),
    grouped('Material data', 'material',
      section('Material Catalog', r('Weld diameters', 'diameters'), r('Material Group', 'material_parts'), r('Material Grades', 'material_types')),
      section('Suppliers & Certificates', r('Material supplier', 'suppliers'), r('Certifications', 'certifications'))),
    grouped('NDT data', 'ndt',
      section('NDT References', r('NDT process groups', 'ndt_groups'), r('NDT process', 'ndt_processes'), r('Defect codes', 'ndt_defect_codes'), r('NDT locations', 'ndt_locations')),
      section('PWHT References', r('PWHT process', 'pwht_processes'), r('PWHT locations', 'pwht_locations'))),
    grouped('Project Operations', 'welding',
      section('Subprojects & Isometrics', r('Subprojects', 'projects'), WELD_ISO_OVERVIEW),
      section('Welds & Spools', r('Weld Register', 'welds'), r('Spools', 'spool_names')),
      section('Inspection & Testing', p('NDT/PWHT Manager', MANAGER_PATH, { resources: ['welds', 'inspection_requests'] }), p(NDT_BATCH_TITLE, NDT_BATCH_PATH, { resources: ['welds', 'inspection_results', 'inspection_requests'], area: NDT_BATCH_AREA })),
      section('Project Team', p('QA/QC Assignments', '/welding/qa_assignments', { resources: ['qa_assignments', 'qa_engineers'] })),
      section('Export', p('Export Weld Data', '/welding/reports', { reports: ['lisl', 'wdi', 'inspection-results', 'weld-cards', 'tracer', 'welder', 'open-welds'], area: '81' }))),
    grouped('Releases', 'releases',
      section('Release Workflows', p('Prefab release', '/welding/releases?view=prefab', { resources: ['releases'] }), p('Field release', '/welding/releases?view=field', { resources: ['releases'] }), p('Assign Iso to FWP', '/welding/field_packages?tab=assign', { resources: ['field_packages'] }), r('Hydrotest release', 'test_systems')),
      section('Punch Lists & Flanges', r('Punch lists', 'punchlists'), r('Flange Management', 'flanges'))),
    grouped('System', 'system',
      section('Accounts & Permissions', PASSWORD, r('User accounts', 'users'), r('Profiles', 'profiles'), r('Signatures', 'signatures')),
      section('Company Records', r('Company data', 'company_data'), r('Companies', 'companies')),
      section('Document Setup', r('Attachment names', 'attachment_names'), r('Documents', 'attachments'))),
  ] },
  { key: 'mto', title: 'Material Core', module: 'materials', color: MATERIAL_CORE_COLOR, description: 'Material take-off, ordering, stock and logistics.', dashboard: DASHBOARD, groups: [
    START,
    grouped('Materials', 'materials',
      section('Material Catalog', r('Material database', 'materials'), r('Material Group', 'material_parts'), r('Material Grades', 'material_types'), r('UOMs', 'uoms')),
      section('Spools & Phases', r('Spools', 'spool_names'), r('Operation Phases', 'operation_phases')),
      section('Suppliers', r('Material supplier', 'suppliers'))),
    grouped('Order / Take in', 'orders',
      section('Purchasing & Receipts', p('Request for Quotation', '/materials/request-for-quotation', { resources: ['iso_materials', 'orders', 'order_lines'] }), p('Order materials', '/materials/order-materials', { resources: ['iso_materials', 'orders', 'order_lines'] }), p('Pending order', '/materials/pending-orders', { resources: ['orders', 'order_lines'] }), p('Material take in', '/materials/take-in', { resources: ['receipts', 'orders', 'order_lines'] })),
      section('Inventory & Materials', r('Material inventory', 'stock'), p('Materials list', '/materials/materials-list', { resources: ['iso_materials', 'stock'], area: '78' })),
      section('Archive & Certificates', p('Order archive', '/materials/order-archive', { resources: ['orders', 'order_lines'] }), r('Certifications', 'certifications'))),
    grouped('Projects data', 'projects',
      section('Project Execution', r('Sub-projects', 'projects'), p('Isometric execution', '/materials/iso-execution', { resources: ['iso_materials', 'stock', 'reservations'] }), r('Pick List archive', 'picklists')),
      section('Drawings', ISO_OVERVIEW)),
    { title: 'Cut List', icon: 'calculations', items: [CUT_LIST_STANDARDS, CUT_LIST_DATA], sections: [section('Standards', CUT_LIST_STANDARDS, CUT_LIST_DATA)] },
    grouped('Logistic', 'logistics',
      section('Services & Requests', r('Service companies', 'service_companies'), p('Service request', '/materials/service-spools', { resources: ['spools', 'service_requests'] }), p('Service req. - Materials', '/materials/service-materials', { resources: ['iso_materials', 'service_requests'] }), r('Request archive', 'service_requests')),
      section('Laydown', r('Laydown areas', 'laydowns'), r('Laydown materials', 'material_laydowns'))),
    grouped('System', 'system',
      section('Accounts & Permissions', PASSWORD, r('User accounts', 'users'), r('Profiles', 'profiles')),
      section('Company Records', r('Company data', 'company_data'), r('Storehouses', 'warehouses')),
      section('Document Setup', r('Documents', 'attachments'))),
  ] },
];
export const PILOT_MAP = Object.fromEntries(PILOTS.map(pilot => [pilot.key, pilot])) as Record<PilotKey, Pilot>;

/** The same path `resourcePath()` produces for a resource page. */
export const resourcePagePath = (key: string) => `/${RESOURCE_MAP[key].module === 'general' ? 'workspace' : RESOURCE_MAP[key].module}/${key}`;
/** The in-pilot link of an item (may carry a query string), or undefined for a control. */
export const pilotItemPath = (item: PilotItem) => item.path ?? (item.resource ? resourcePagePath(item.resource) : undefined);
/** Resources the account must be able to read for the item to be shown. */
export const pilotItemResources = (item: PilotItem) => item.resources ?? (item.resource ? [item.resource] : []);

const pathOnly = (path: string) => (path.split('?')[0].replace(/\/+$/, '') || '/');
/** Pages every pilot opens: the dashboard, project/isometric workspace, shared records and administration. */
const SHARED_PAGE = /^\/(?:$|dashboard$|workspace(?:\/|$)|settings(?:\/|$))/;
/** Shared-looking pages of one pilot only: Signatures is a Weld Pilot page (area 96 belongs to Weld Pilot). */
const ONE_PILOT_PAGES: Record<string, PilotKey[]> = { '/settings/signatures': ['weld'] };

/**
 * Which pilots a page belongs to. Shared workspace pages belong to both; otherwise a page belongs to every
 * pilot whose menu lists it; pages in neither menu follow their module (materials → MTO, welding → Weld).
 */
export function pagePilots(pathname: string): PilotKey[] {
  const path = pathOnly(pathname);
  if (ONE_PILOT_PAGES[path]) return [...ONE_PILOT_PAGES[path]];
  if (SHARED_PAGE.test(path)) return [...PILOT_KEYS];
  const listed = PILOTS.filter(pilot => pilot.groups.some(group => group.items.some(item => { const target = pilotItemPath(item); return target !== undefined && pathOnly(target) === path; }))).map(pilot => pilot.key);
  if (listed.length) return listed;
  if (/^\/materials(?:\/|$)/.test(path)) return ['mto'];
  if (/^\/welding(?:\/|$)/.test(path)) return ['weld'];
  return [...PILOT_KEYS];
}

/**
 * Pilots the account may enter. The server lists them (`user.pilots`: the applications enabled on the account; what it
 * may open inside is decided per area); otherwise they follow the projected module levels of the single profile.
 */
export const allowedPilots = (user: Pick<User, 'permissions' | 'pilots'>): Pilot[] => user.pilots ? PILOTS.filter(pilot => user.pilots!.includes(pilot.key)) : PILOTS.filter(pilot => (user.permissions[pilot.module] || 0) > 0);

/** Where an old, un-prefixed URL now lives. Materials pages go to MTO, everything else to Weld, unless only the other pilot is open to the account and also has the page. */
export function legacyPilotPath(pathname: string, allowed: PilotKey[] = [...PILOT_KEYS]): string {
  const preferred: PilotKey = /^\/materials(?:\/|$)/.test(pathname) ? 'mto' : 'weld';
  const other: PilotKey = preferred === 'weld' ? 'mto' : 'weld';
  const pilot = !allowed.includes(preferred) && allowed.includes(other) && pagePilots(pathname).includes(other) ? other : preferred;
  return `/${pilot}${pathname === '/' ? '' : pathname}`;
}

// ----- menu items the account may not open ------------------------------------------------------------------------------
/** What the account's profile allows, as the menu asks for it. */
export interface MenuRights { delivered: (path: string) => boolean; canRecord: (resource: string) => boolean; canReadReport: (report: string) => boolean; /** Show on a page area; absent: page areas are not checked. */ canArea?: (area: string) => boolean }
const areaOpen = (item: PilotItem, rights: MenuRights) => !item.area || !rights.canArea || rights.canArea(item.area);
/**
 * `open`: the page opens. `no-rights`: the page is delivered but the profile may not open it; the menu shows the item greyed
 * and the page says "You do not have rights to open this page." `hidden`: the page does not exist in this workspace.
 */
export type MenuItemState = 'open' | 'no-rights' | 'hidden';
export function pilotItemState(item: PilotItem, rights: MenuRights): MenuItemState {
  const needed = pilotItemResources(item);
  if (item.action) {
    if (needed.some(key => !RESOURCE_MAP[key] || !rights.delivered(resourcePagePath(key)))) return 'hidden';
    return needed.every(key => rights.canRecord(key)) && areaOpen(item, rights) ? 'open' : 'no-rights';
  }
  const to = pilotItemPath(item);
  if (!to || (item.resource && !RESOURCE_MAP[item.resource]) || !rights.delivered(pathOnly(to))) return 'hidden';
  return needed.every(key => rights.canRecord(key)) && (!item.reports || item.reports.some(key => rights.canReadReport(key))) && areaOpen(item, rights) ? 'open' : 'no-rights';
}
/** The state of the page at `pathname` in a pilot: that of its menu items (open when any item opens it), or `unlisted` for a page without a menu item. */
export function pilotPageState(pilot: Pilot, pathname: string, rights: MenuRights): MenuItemState | 'unlisted' {
  const states = [pilot.dashboard, ...pilot.groups.flatMap(group => group.items)].filter(item => { const to = pilotItemPath(item); return !item.action && to !== undefined && pathOnly(to) === pathOnly(pathname); }).map(item => pilotItemState(item, rights));
  return states.includes('open') ? 'open' : states.includes('no-rights') ? 'no-rights' : 'unlisted';
}
export const NO_RIGHTS_TEXT = 'You do not have rights to open this page.';

// ----- the Core selector -------------------------------------------------------------------------------------------------
/**
 * Cores announced on the selector that are not built yet (client design 20.11.2026): shown with "Coming soon", never opened.
 * `icon` is drawn by the client (`client/pilot.tsx`).
 */
export interface ComingCore { key: string; title: string; color: string; description: string; icon: 'tools' | 'finance' | 'teams' }
export const COMING_CORES: ComingCore[] = [
  { key: 'tools', title: 'Tools & Equipment Core', color: '#2563eb', description: 'Tools and equipment inventory, allocation, maintenance and certification.', icon: 'tools' },
  { key: 'finance', title: 'Finance & Calculation Core', color: '#16a34a', description: 'Cost estimation, calculations, budgets and financial tracking.', icon: 'finance' },
  { key: 'teams', title: 'Teams Core', color: '#7c3aed', description: 'Team management, roles, permissions and workload.', icon: 'teams' },
];

/** Pages that are only the start of a Core: a sign-in that lands on one of them shows the selector instead. */
const CORE_START = /^\/(?:|dashboard|workspace\/main-projects)\/?$/;
/**
 * Where the browser goes right after a successful sign-in (client request 20.11.2026: "Choosing the Core must appear at
 * log-in"). The Core is chosen at every sign-in, so an address that only names a Core (`/weld`, `/mto/dashboard`, the main
 * project choice), e.g. the tab of an earlier session, opens the selector `/`. A deep link to a page inside a Core
 * (`/weld/workspace/isometrics/x`, `/mto/materials/stock`) keeps working: that page opens after sign-in.
 */
export function pathAfterSignIn(pathname: string): string {
  const { pilot, path } = splitPilotPath(pathname);
  return CORE_START.test(pilot ? path : pathname) ? '/' : pathname;
}

// ----- the Switch fan ----------------------------------------------------------------------------------------------------
/** How a Core appears in the fan that opens from the sidebar's Switch button. */
export type CoreFanState = 'active' | 'open' | 'soon' | 'disabled';
export interface CoreFanItem { key: string; label: string; color: string; icon: PilotKey | ComingCore['icon']; state: CoreFanState; /** Text shown under the name: "Active", "Coming soon", "Not enabled"; empty for a Core that opens. */ stateText: string }
const FAN_LABELS: Record<string, string> = { tools: 'Tools & Equipment', finance: 'Finance & Calculation', teams: 'Teams Core' };
/**
 * The pills of the Switch fan, in order: Weld Core, Material Core, then the Cores that are not built yet. `allowed`: the Cores
 * the account may enter; `current`: the Core in use ("Active", not a link). A built Core the account may not enter is "Not enabled".
 */
export function coreFanItems(allowed: PilotKey[], current: PilotKey): CoreFanItem[] {
  const built = PILOTS.map((pilot): CoreFanItem => { const state: CoreFanState = pilot.key === current ? 'active' : allowed.includes(pilot.key) ? 'open' : 'disabled'; return { key: pilot.key, label: pilot.title, color: pilot.color, icon: pilot.key, state, stateText: state === 'active' ? 'Active' : state === 'disabled' ? 'Not enabled' : '' }; });
  return [...built, ...COMING_CORES.map((core): CoreFanItem => ({ key: core.key, label: FAN_LABELS[core.key] || core.title, color: core.color, icon: core.icon, state: 'soon', stateText: 'Coming soon' }))];
}
