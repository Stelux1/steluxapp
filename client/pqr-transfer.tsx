import { useEffect, useState } from 'react';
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

export function PqrFile({item}:{item:Row}) {
  const size = Number(item.size), name = String(item.name);
  const [busy,setBusy] = useState(false), [error,setError] = useState('');
  const [ready,setReady] = useState<{id:string,url:string}>();
  useEffect(() => () => { if (ready) URL.revokeObjectURL(ready.url); }, [ready]);
  if (ready && ready.id === item.id) return <a className="text-link" href={ready.url} download={name}>Save {name}</a>;
  if (size <= PQR_PART || !/\.pdf$/i.test(name)) return <a className="text-link" href={apiUrl('/files/'+item.id)} target="_blank" rel="noopener noreferrer">{name}</a>;
  async function open() {
    setBusy(true); setError('');
    try {
      const parts: Blob[] = [];
      for (let offset=0;offset<size;offset+=PQR_PART) {
        const part = await apiBlob('/files/'+item.id+'?part='+parts.length);
        if (part.size !== Math.min(size-offset,PQR_PART)) throw new Error('Incomplete download.');
        parts.push(part);
      }
      if (!(await parts[0].slice(0,1024).text()).includes('%PDF-')) throw new Error('Invalid PDF.');
      const url = URL.createObjectURL(new Blob(parts,{type:'application/pdf'}));
      setReady({id:item.id,url});
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <><button type="button" className="text-link" disabled={busy} onClick={() => void open()}>{busy ? 'Preparing PDF…' : 'Prepare download for '+name}</button>{error && <small role="alert">{error}</small>}</>;
}
