import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PqrFile, readLargePdf } from '../client/pqr-transfer.tsx';
import { PQR_PART } from '../shared/pqr-transfer.ts';
import type { Row } from '../shared/types.ts';

const item = {id:'sample', name:'drawing.PDF', size:PQR_PART + 5, _archived:false, _version:1, _createdAt:'', _updatedAt:''} satisfies Row;

test('the PQR number opens a preview without a download attribute', () => {
  const render = (size: number) => renderToStaticMarkup(createElement(PqrFile, {item:{...item,size}, number:'ROT 1'}));
  assert.match(render(100), /target="_blank"/);
  assert.match(render(item.size), /<button .*?>ROT 1<\/button>/);
  assert.doesNotMatch(render(100) + render(PQR_PART+1), /download/i);
});

test('large previews preserve bytes and reject truncated parts', async t => {
  const bytes = Buffer.alloc(PQR_PART+5);
  bytes.write('%PDF-1.5');
  bytes.write('%%EOF',PQR_PART);
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url:string) => {
    const start = Number(url.split('?part=')[1])*PQR_PART;
    return new Response(bytes.subarray(start,start+PQR_PART));
  });
  const pdf = await readLargePdf(item);
  assert.equal(pdf.type, 'application/pdf');
  assert.deepEqual(Buffer.from(await pdf.arrayBuffer()),bytes);
  fetchMock.mock.mockImplementation(async () => new Response('short'));
  await assert.rejects(readLargePdf(item), /Incomplete PDF/);
});
