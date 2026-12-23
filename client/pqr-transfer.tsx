import { useState } from 'react';
import { previewPdf, PdfPreviewClosedError } from './pdf-preview.ts';
import { PQR_PART } from '../shared/pqr-transfer.ts';
import type { Row } from '../shared/types.ts';
import { api, apiBlob, apiUrl } from './api.ts';

export async function uploadLargePdf(id: string, file: File, progress: (value:string) => void) {
  const token = crypto.randomUUID();
  for (let offset = 0; offset < file.size; offset += PQR_PART) {
    progress('Uploading ' + (1 + offset / PQR_PART) + ' of ' + Math.ceil(file.size / PQR_PART) + '…');
    const body = new FormData();
    body.set('token',token); body.set('name',file.name); body.set('size',String(file.size)); body.set('offset',String(offset));
    body.set('file',file.slice(offset,offset+PQR_PART),'part.bin');
    const response = await api<{received:number;record?:Row}>('/pqr/' + id + '/pdf-part',{method:'POST',body});
    if (response.received !== Math.min(file.size,offset+PQR_PART) || (response.received === file.size && !response.record)) throw new Error('Incomplete upload.');
  }
}

export async function readLargePdf(item: Row) {
  const size = Number(item.size);
  const parts: Blob[] = [];
  for (let offset = 0; offset < size; offset += PQR_PART) {
    const part = await apiBlob('/files/' + item.id + '?part=' + parts.length);
    if (part.size !== Math.min(size - offset, PQR_PART)) throw new Error('Incomplete PDF.');
    parts.push(part);
  }
  if (!(await parts[0].slice(0, 1024).text()).includes('%PDF-')) throw new Error('Invalid PDF.');
  return new Blob(parts, {type: 'application/pdf'});
}

export function PqrFile({item, number}: {item: Row; number?: string}) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const name = String(item.name);
  const props = {className: number ? 'record-link wps-document-link' : 'text-link', title: number ? 'Open PQR in a new tab — ' + name : name};
  if (Number(item.size) <= PQR_PART || !/\.pdf$/i.test(name)) {
    return <a {...props} href={apiUrl('/files/' + item.id)} target="_blank" rel="noopener noreferrer">{number || name}</a>;
  }
  async function open() {
    setBusy(true); setError('');
    try {
      await previewPdf(() => readLargePdf(item));
    } catch (e) {
      if (!(e instanceof PdfPreviewClosedError)) setError((e as Error).message);
    } finally { setBusy(false); }
  }
  return <><button type="button" {...props} disabled={busy} onClick={() => void open()}>{number || name}</button>{error && <small role="alert">{error}</small>}</>;
}
