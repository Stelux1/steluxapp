import { Check, Minus, X } from 'lucide-react';
import { formatNumber } from './api.ts';
import { kpiFigure, type PhaseFlag, type IsoKpi } from '../shared/iso-list.ts';

/** A tick, cross, orange minus ("ready, not signed off", Pfb / Fld only) or empty dash, with a text alternative and a tooltip naming the flag. */
export function FlagMark({ flag, title }: { flag: PhaseFlag; title: string }) {
  const state = flag === 'ready' ? 'ready, not signed off' : flag === null ? 'not applicable' : flag ? 'yes' : 'no';
  const kind = flag === 'ready' ? 'ready' : flag === null ? 'na' : flag ? 'yes' : 'no';
  return <span className={`iso-flag ${kind}`} role="img" aria-label={`${title}: ${state}`} title={`${title}: ${state}`}>{flag === null || flag === 'ready' ? <Minus size={15} aria-hidden="true"/> : flag ? <Check size={16} aria-hidden="true"/> : <X size={15} aria-hidden="true"/>}</span>;
}

/** The six key figures above the list: "Total Isometrics" as a plain number, every other card as its share and n / total. */
export function IsoKpiCards({ cards }: { cards: IsoKpi[] }) {
  return <section className="iso-kpis" aria-label="Isometric key figures">{cards.map(card => <div className="panel iso-kpi" key={card.key}>
    <small>{card.label}</small>
    <strong>{kpiFigure(card)}</strong>
    {card.key !== 'total' && <>
      <span>{formatNumber(card.count, 0)} / {formatNumber(card.total, 0)}</span>
      <div className="iso-kpi-bar" role="presentation"><span style={{ width: `${Math.min(100, card.percent)}%` }}/></div>
    </>}
  </div>)}</section>;
}
