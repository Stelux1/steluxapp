import { diameterList } from './diameter-list.ts';
import type { Row } from './types.ts';
import { DIAMETER_CHART, chartPosition, chartRecord, diameterStandard, dnName, type ChartSize } from './diameter-standard.ts';
import { weldLocation } from './weld-entry.ts';

export const nps = (size: ChartSize) => size.inchName.replace('.', ' ');

/** Keep legacy records intact. A missing chart row is materialized only when a weld is saved. */
export function standardDiameters(all: Row[], enabled: Row[], site?: Row) {
  const standard = diameterStandard(site);
  const allowed = new Set(enabled.map(row => row.id));
  return DIAMETER_CHART.flatMap((size, i): Row[] => {
    const name = 'NPS ' + nps(size);
    const matches = all.filter(row => row.diameter === name || chartPosition(row.diameter) === i);
    const available = matches.filter(row => allowed.has(row.id));
    if (matches.length && !available.length) return [];
    const preferred = standard === 'EN (DN)' ? dnName(size.dn) : size.inchName;
    const exact = available.filter(row => Number(row.size) === size.od && Number(row.sizeinch) === size.inch);
    const existing = exact.find(row => row.diameter === preferred) ?? exact[0];
    if (existing) return [existing];
    if (matches.some(row => row.diameter === name)) return [];
    return [{ ...chartRecord(size,standard,i), diameter: matches.some(row => row.diameter === preferred) ? name : preferred,
      id: 'nps-dn-' + size.dn, _version: 0, _createdAt: '', _updatedAt: '', _archived: false } as Row];
  });
}

// Preserve existing IDs and site exclusions. Extra chart records are materialized only on save.
export function diameterChoices(all: Row[], enabled: Row[], site?: Row, fittings = false) {
  const basic = standardDiameters(all, enabled, site);
  const allowed = new Set(enabled.map(row => row.id));
  return diameterList.flatMap(([label, dn, od], index): Row[] => {
    if (typeof dn === 'number' && DIAMETER_CHART.some(size => size.dn === dn)) {
      const size = DIAMETER_CHART.find(size => size.dn === dn)!;
      const row = basic.find(item => Number(item.sizeinch) === size.inch);
      return row ? [{ ...row, optionLabel: label }] : [];
    }
    if (!fittings && typeof dn !== 'number') return [];
    const match = all.find(item => item.diameter === label);
    if (match) return allowed.has(match.id) ? [match] : [];
    return [{ id: 'chart-dn-' + dn, diameter: label, sorting: index + 1, _version: 0, _archived: false,
      _createdAt: '', _updatedAt: '', ...(typeof od === 'number' ? { size: od, sizeinch: parseFloat(label), outline: Math.round(Math.PI * od * 10) / 10 } : { size: parseFloat(od) }) }];
  });
}

export const BASIC_TYPES = ['Field','Shop'].flatMap(location =>
  [['BW','BW',''],['FL','Filet Weld','/SW'],['BR','Olet','/BR']].map(([joint,label,suffix]) => ({
    code: (location === 'Field' ? 'FW' : 'S') + suffix, name: location + ' weld ' + label, location, joint,
  })));

export function basicType(row?: Record<string,unknown>) {
  if (!row) return;
  const name = String(row.name ?? '').trim();
  const direct = BASIC_TYPES.find(type => type.name === name || type.code === name);
  if (direct) return direct;
  const location = weldLocation(row);
  const joint = /\bfillet|\bfilet/i.test(name) ? 'FL' : /\bbutt\b/i.test(name) ? 'BW' : /\bbranch|olet/i.test(name) ? 'BR' : String(row.jointType || '').toUpperCase();
  return BASIC_TYPES.find(type => type.location === location && type.joint === joint);
}

export function typeOptions(rows: Row[], keep?: unknown) {
  const options = BASIC_TYPES.flatMap(type => {
    const matches = rows.filter(row => basicType(row) === type);
    const record = matches.find(row => row.id === keep) ?? matches.find(row => row.name === type.code || row.name === type.name) ?? matches[0];
    return record ? [{ value: record.id, label: type.code, disabled: false }] : [];
  });
  const old = rows.find(row => row.id === keep);
  if (old && !options.some(option => option.value === keep)) options.push({value:old.id,label:String(old.name),disabled:true});
  return options;
}
