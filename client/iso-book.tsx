import { previewPdf } from './pdf-preview.ts';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { BookOpen, ChevronDown, FileText, Loader2 } from 'lucide-react';
import type { Row } from '../shared/types.ts';
import { BOOK_GROUPING_LABELS, BOOK_GROUPINGS, type BookGrouping, type BookPartsResponse } from '../shared/iso-book.ts';
import { api, ApiError, currentPilot } from './api.ts';
import { Modal } from './components.tsx';

/** The merged book as a blob: a POST (the choice is a body, not a URL), with the pilot of the current page. */
async function bookBlob(body: unknown): Promise<{ blob: Blob; pages: number }> {
  const pilot = currentPilot();
  const response = await fetch('/api/iso-book', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Stelux-Request': '1', ...(pilot ? { 'X-Stelux-Pilot': pilot } : {}) }, body: JSON.stringify(body) });
  if (!response.ok) { const failure = await response.json().catch(() => ({})) as { error?: string }; throw new ApiError(failure.error || 'The ISO Book could not be created. Try again.', response.status); }
  return { blob: await response.blob(), pages: Number(response.headers.get('x-iso-book-pages')) || 0 };
}

/**
 * ISO Book dialog: the parts of the book as checkboxes in the reference order. `choose` lets the user pick the
 * isometrics inside the dialog ("Generate multiple books"); otherwise `isos` are the ones named by the caller.
 */
export function IsoBookDialog({ isos, choose = false, grouping: initialGrouping = 'by-isometric', onClose }: { isos: Row[]; choose?: boolean; /** How several isometrics are combined when the dialog opens ("Generate grouped Iso book" opens it on by-part). */ grouping?: BookGrouping; onClose: () => void }) {
  const id = useId();
  const [picked, setPicked] = useState<string[]>(choose ? [] : isos.map(iso => iso.id));
  const [rotatePrint,setRotatePrint] = useState(true);
  const [reload, setReload] = useState(0);
  const [partsResult, setPartsResult] = useState<{
    requestKey: string; listing: BookPartsResponse | null; error?: string;
  } | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set()), [grouping, setGrouping] = useState<BookGrouping>(initialGrouping);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState('');
  const first = useRef(true);
  const key = picked.join(',');
  const requestKey = `${reload}:${key}`;
  const currentResult = key && partsResult?.requestKey === requestKey ? partsResult : null;
  const listing = currentResult?.listing ?? null;
  const loadError = currentResult?.error;
  const loading = Boolean(key && !currentResult);
  useEffect(() => {
    if (!key) return;
    let live = true;
    api<BookPartsResponse>(`/iso-book/parts?isoIds=${encodeURIComponent(key)}`).then(result => {
      if (!live) return;
      const initial = first.current;
      first.current = false;
      setPartsResult({ requestKey, listing: result });
      // Initially select every available part. Keep the user's selection on later requests.
      const available = new Set(result.parts.filter(part => part.available).map(part => part.key));
      // The combined list already includes each phase. Extra copies are opt-in.
      const defaults = new Set([...available].filter(key => !key.startsWith('mto-phase:') && key !== 'mto-report'));
      setChecked(old => initial ? defaults : new Set([...old].filter(part => available.has(part))));
    }).catch(failure => {
      if (live) setPartsResult({ requestKey, listing: null, error: failure instanceof ApiError ? failure.message : 'The parts of the book could not be loaded.' });
    });
    return () => { live = false; };
  }, [key, requestKey]);
  const available = useMemo(() => (listing?.parts || []).filter(part => part.available), [listing]);
  const unavailable = useMemo(() => (listing?.parts || []).filter(part => !part.available), [listing]);
  const ordered = available.filter(part => checked.has(part.key)).map(part => part.key);
  const title = picked.length === 1 ? String(isos.find(iso => iso.id === picked[0])?.isoNo ?? '') : `${picked.length} isometrics`;
  const toggle = (partKey: string, on: boolean) => { setChecked(old => { const next = new Set(old); if (on) next.add(partKey); else next.delete(partKey); return next; }); setDone(''); };
  async function generate(event: FormEvent) {
    event.preventDefault(); if (busy || loading || !ordered.length || !picked.length) return;
    setBusy(true); setError(''); setDone('');
    try {
      if (picked.length === 1) {
        const query = new URLSearchParams({isoId:picked[0], rotatePrint:rotatePrint ? '1' : '0'});
        const pilot = currentPilot();
        if (pilot) query.set('pilot',pilot);
        ordered.forEach(part => query.append('parts',part));
        const tab = window.open('', '_blank');
        if (!tab) throw new Error('Allow pop-ups to preview the ISO Book.');
        tab.opener = null;
        tab.document.body.textContent = 'Preparing PDF…';
        tab.location.replace('/api/iso-book/preview.pdf?' + query.toString());
        setDone('Preparing the ISO Book in a new tab.');
        return;
      }
      let pages = 0;
      await previewPdf(async () => {
        const result = await bookBlob({ isoIds: picked, parts: ordered, grouping, rotatePrint });
        pages = result.pages;
        return result.blob;
      });
      setDone(`The ISO Book opened in a new tab (${pages} ${pages === 1 ? 'page' : 'pages'}). Files that could not be placed in it are listed on its last page.`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The ISO Book could not be created. Try again.'); } finally { setBusy(false); }
  }
  return <Modal title="ISO Book" subtitle={picked.length ? title : 'Choose isometrics'} onClose={onClose} wide>
    <form onSubmit={event => void generate(event)} aria-busy={busy || loading} className="iso-book-form">
      <div className="modal-body">
        {error && <div className="alert error" role="alert">{error}</div>}
        {done && <div className="alert success" role="status"><FileText size={15} aria-hidden="true"/> {done}</div>}
        {choose && <fieldset className="iso-book-isos" disabled={busy}><legend>Isometrics</legend>
          <div className="iso-book-bulk"><button type="button" className="text-link" onClick={() => { setPicked(isos.map(iso => iso.id)); setDone(''); }}>Check all</button><button type="button" className="text-link" onClick={() => { setPicked([]); setDone(''); }}>Clear</button><span role="status">{picked.length} of {isos.length} checked</span></div>
          {isos.length ? <ul>{isos.map(iso => <li key={iso.id}><label><input type="checkbox" checked={picked.includes(iso.id)} onChange={event => { setPicked(old => event.target.checked ? [...old, iso.id] : old.filter(item => item !== iso.id)); setDone(''); }}/><span>{String(iso.isoNo)}</span></label></li>)}</ul> : <p className="muted">This project has no isometrics yet.</p>}
        </fieldset>}
        {picked.length > 1 && listing && <fieldset className="iso-book-grouping" disabled={busy}><legend>Book grouping</legend>
          {BOOK_GROUPINGS.map(value => <label key={value}><input type="radio" name={`${id}-grouping`} value={value} checked={grouping === value} onChange={() => { setGrouping(value); setDone(''); }}/><span>{BOOK_GROUPING_LABELS[value]}</span></label>)}
        </fieldset>}
        {!picked.length ? <p className="muted" role="status">Check at least one isometric to see the parts of the book.</p>
          : loading ? <p role="status"><Loader2 size={15} className="spin" aria-hidden="true"/> Loading the parts…</p>
          : loadError ? <div className="alert error" role="alert">{loadError} <button type="button" className="text-link" onClick={() => setReload(count => count + 1)}>Try again</button></div>
          : listing && <fieldset className="iso-book-parts" disabled={busy}><legend>Parts of the book</legend>
            <div className="iso-book-bulk">
              <strong role="status">{ordered.length} of {available.length} available parts selected</strong>
              <button type="button" className="text-link" disabled={ordered.length === available.length} onClick={() => { setChecked(new Set(available.map(part => part.key))); setDone(''); }}>Select all available</button>
              <button type="button" className="text-link" disabled={!ordered.length} onClick={() => { setChecked(new Set()); setDone(''); }}>Clear selection</button>
            </div>
            {available.length > 0 ? <ul className="iso-book-available">{available.map(part => <li key={part.key}>
              <label><input type="checkbox" checked={checked.has(part.key)} onChange={event => toggle(part.key, event.target.checked)}/><span>{part.label}{part.position && <small>{part.position === 'Before Isometric' ? 'Before the isometric' : 'After the isometric'}</small>}</span></label>
            </li>)}</ul> : <p className="muted">No parts are available for the selected isometrics.</p>}
            {unavailable.some(part => part.key === 'cut-list') && <label className="muted"><input type="checkbox" disabled/> Cut list — complete the Cut List first to include its PDF.</label>}
            {unavailable.length > 0 && <details className="iso-book-unavailable">
              <summary>Unavailable parts ({unavailable.length})<ChevronDown size={16} aria-hidden="true"/></summary>
              <ul>{unavailable.map(part => <li key={part.key}><strong>{part.label}</strong>{part.reason && <small>{part.reason}</small>}</li>)}</ul>
            </details>}
          </fieldset>}
        {listing && ordered.some(part => ['isometric','lisl','lisl:lisl-gu'].includes(part)) && <label className="iso-book-print">
          <input type="checkbox" checked={rotatePrint} onChange={e => setRotatePrint(e.target.checked)}/> Rotate drawing and LISL Report 180° for printing
        </label>}
        {listing && <small className="iso-book-limits">A book may hold at most {listing.limits.pages} pages and {Math.round(listing.limits.inputBytes / 1024 / 1024)} MB of uploaded files. Uploaded PDFs and PNG / JPEG images are included; other file types are listed on the last page.</small>}
      </div>
      <div className="modal-footer"><button type="button" className="btn" onClick={onClose}>Close</button><button type="submit" className="btn primary" disabled={busy || loading || !ordered.length || !picked.length}>{busy ? <><Loader2 size={15} className="spin"/>Creating the book…</> : 'Create ISO Book'}</button></div>
    </form>
  </Modal>;
}

/** "ISO Book" button of the isometric page in MTO Pilot (Weld Pilot has the entry in its Reports menu). */
export function IsoBookButton({ iso }: { iso: Row }) {
  const [open, setOpen] = useState(false);
  return <><button className="btn" onClick={() => setOpen(true)}><BookOpen size={15}/>ISO Book</button>{open && <IsoBookDialog isos={[iso]} onClose={() => setOpen(false)}/>}</>;
}
