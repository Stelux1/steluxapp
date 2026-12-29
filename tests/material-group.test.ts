import test from 'node:test';
import assert from 'node:assert/strict';
import { materialGroupChoices } from '../shared/material-db.ts';

test('group selection combines visible materials with active catalog entries and keeps edit spelling', () => {
  const row = { _version: 1, _createdAt: '', _updatedAt: '', _archived: false };
  const materials = [{...row,id:'1',materialGroup:'CAP'}, {...row,id:'2',materialGroup:' Cap '}, {...row,id:'3',materialGroup:' '}, {...row,id:'4',materialGroup:'OLD',_archived:true}];
  const parts = [{...row,id:'5',name:'Cap'}, {...row,id:'6',name:'Blind flange'}, {...row,id:'7',name:'Deleted',_archived:true}];
  assert.deepEqual(materialGroupChoices(materials,parts), [
    {value:'Blind flange', label:'Blind flange', count:0}, {value:'CAP', label:'CAP', count:2}
  ]);
  assert.equal(materialGroupChoices(materials,parts,'cap')[1].value,'cap');
});
