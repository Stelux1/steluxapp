import test from 'node:test';
import assert from 'node:assert/strict';
import { inlineChargeReason, weldDiameterCheck, compositeEnds } from '../shared/weld-entry.ts';
import { diameterChoices } from '../shared/weld-standards.ts';
import { diameterList } from '../shared/diameter-list.ts';

test('all spreadsheet fittings are available on certificates and both ends are weld sizes', () => {
  const choices = diameterChoices([],[],undefined,true);
  assert.equal(choices.length,295);
  const sizes = new Set(diameterChoices([],[]).map(row => String(row.sizeinch)));
  assert.equal(sizes.size,44);
  for (const [name] of diameterList.filter(([name]) => name.includes('x'))) {
    const ends = compositeEnds(name);
    assert.equal(ends.length,2,name);
    assert.ok(ends.every(size => sizes.has(size)),name);
  }
});

test('LISL allows an approved reducer on different welds after explicit confirmation', () => {
  const cert = { id:'c', controlled:true, accepted:true, diameter:'3x2"', chargeNo:'ABC' };
  const context = { certificates:new Map([['c',cert],['p',{...cert,diameter:'2"'}]]), diameters:new Map([['three',{sizeinch:'3'}],['two',{sizeinch:'2'}]]) };
  assert.equal(inlineChargeReason(cert),'');
  assert.equal(inlineChargeReason({...cert,accepted:false}),'Needs Accepted');
  const weld = {diameterId:'two',certificate1Id:'c',certificate2Id:'p'};
  assert.deepEqual(weldDiameterCheck(weld,context).choices,['3','2']);
  assert.equal(weldDiameterCheck(weld,context).ok,false);
  assert.ok(weldDiameterCheck({...weld,defaultDiameter:'2'},context).ok);
  assert.ok(weldDiameterCheck({...weld,diameterId:'three',defaultDiameter:'3'},context).ok);
  assert.equal(weldDiameterCheck({...weld,defaultDiameter:'3'},context).ok,false);
});
