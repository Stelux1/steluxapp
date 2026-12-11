import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cutListDataEntries, cutListSourcePath, filterCutListData } from '../shared/cut-list-data.ts';
import type { Row } from '../shared/types.ts';

const row = (id: string, values: Partial<Row>): Row => ({ id, _archived: false, _version: 1, _createdAt: '', _updatedAt: '', ...values });

test('Cut List Data shows readable entries from the active main project and links their source revision', () => {
  const rows = {
    projects: [row('p1', { siteId: 'north', internnumber: 'P01' }), row('p2', { siteId: 'north', internnumber: 'P02' }),
      row('foreign', { siteId: 'south' }), row('weld-only', { siteId: 'north', mtoPilot: false })],
    isometrics: [row('i1', { projectId: 'p1', isoNo: 'ISO-01' }), row('i2', { projectId: 'p2', isoNo: 'ISO-02' }),
      row('i3', { projectId: 'foreign' }), row('i4', { projectId: 'weld-only' })],
    spools: [row('a', { name: 'A', isoId: 'i1' }), row('b', { name: 'B', isoId: 'i2' })],
    cut_list_revisions: [row('first', { isoId: 'i1', revNo: 0 }), row('second', { isoId: 'i1', revNo: 1 })],
    cut_list: [
      row('older', { isoId: 'i1', name: '1', spoolId: 'a' }), row('current', { isoId: 'i1', name: '2', spoolId: 'a', revisionId: 'second' }),
      row('another', { isoId: 'i2', name: '1', spoolId: 'b' }), row('archived', { isoId: 'i2', _archived: true }),
      row('out-of-site', { isoId: 'i3' }), row('out-of-core', { isoId: 'i4' }), row('unreadable', { isoId: 'not-loaded' }),
    ],
  };
  const entries = cutListDataEntries(rows, 'north');
  assert.deepEqual(entries.map(entry => [entry.line.id, entry.revision?.id]), [['current', 'second'], ['older', 'first'], ['another', undefined]]);
  assert.deepEqual(cutListDataEntries(rows, ''), []);
  const ids = (projectId = '', isoId = '', spoolId = '') => filterCutListData(entries, { projectId, isoId, spoolId }).map(entry => entry.line.id);
  assert.deepEqual(ids('p2'), ['another']);
  assert.deepEqual(ids('', 'i1'), ['current', 'older']);
  assert.deepEqual(ids('', '', 'a'), ['current', 'older']);
  assert.deepEqual(ids('p1', 'i1', 'b'), []);
  assert.equal(cutListSourcePath(entries[0]), '/workspace/isometrics/i1?tab=cut-list&cutRevision=second');
  assert.equal(cutListSourcePath(entries[2]), '/workspace/isometrics/i2?tab=cut-list');
});
