import test from 'node:test';
import assert from 'node:assert/strict';
import { inlineChargeReason } from '../shared/weld-entry.ts';

test('LISL explains unapproved and mismatched charges but allows the approved matching charge', () => {
  const cert = { id:'c', controlled:true, accepted:true, diameterId:'three', chargeNo:'ABC' };
  const context = { certificates:new Map([['c',cert]]), diameters:new Map([['three',{sizeinch:'3'}],['two',{sizeinch:'2'}]]) };
  for (const side of [1,2] as const) {
    assert.equal(inlineChargeReason({diameterId:'three'},side,cert,context),'');
    assert.equal(inlineChargeReason({diameterId:'two'},side,cert,context),'Diameter mismatch');
    assert.equal(inlineChargeReason({diameterId:'three'},side,{...cert,accepted:false},context),'Needs Accepted');
  }
});
