'use client';

import { ArrowDownRight, ArrowRight, ChevronRight, CirclePlus, Clock3, LogIn, Plus, Spade, Users, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { roomRequest, saveRecovery } from '../lib/client';
import type { Level, Settings } from '../lib/poker';

const tournament: Level[] = [
  { small: 10, big: 20, minutes: 15 }, { small: 20, big: 40, minutes: 15 },
  { small: 30, big: 60, minutes: 15 }, { small: 50, big: 100, minutes: 15 },
];

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <dialog ref={(element) => {
    if (element && !element.open) element.showModal();
  }} className="modal" onCancel={onClose} onClick={(event) => {
    if (event.target === event.currentTarget) {
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
    }
  }} aria-labelledby="modal-title">
    <div className="modal-heading"><h2 id="modal-title">{title}</h2><button type="button" className="icon-button" onClick={onClose} aria-label="Close"><X size={20} /></button></div>
    {children}
  </dialog>;
}

export function SeatAccess({ code, onSuccess }: { code?: string; onSuccess: (room: string, recovery?: string) => void }) {
  const [recover, setRecover] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const room = (code ?? String(form.get('code'))).trim().toUpperCase();
    setBusy(true);
    setError('');
    try {
      const recovery = String(form.get('recovery') ?? '').trim();
      const response = await roomRequest(`/${encodeURIComponent(room)}`, recover ? { type: 'recover', recovery } : { type: 'join', name: form.get('name') });
      if (!response.data.snapshot) throw new Error(response.data.error ?? 'Could not open the room.');
      const key = response.data.recovery ?? (recover ? recovery : undefined);
      if (key) saveRecovery(room, key);
      onSuccess(room, response.data.recovery);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not reach the room.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="form" onSubmit={submit}>
    {!code && <label>Room code<input name="code" className="code-input" placeholder="6-character code" minLength={6} maxLength={6} required autoCapitalize="characters" autoComplete="off" /></label>}
    {recover
      ? <label>Private recovery code<input name="recovery" required autoComplete="off" minLength={32} maxLength={32} /></label>
      : <label>Display name<input name="name" placeholder="Your name" maxLength={24} required autoComplete="nickname" /></label>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="button primary" disabled={busy} type="submit">{busy ? 'Connecting…' : recover ? 'Recover seat' : 'Join room'}<ArrowRight size={17} /></button>
    <button className="text-button" type="button" onClick={() => { setRecover(!recover); setError(''); }}>{recover ? 'Join with a new seat' : 'Recover an existing seat'}</button>
  </form>;
}

function CreateForm({ onSuccess }: { onSuccess: (room: string, recovery?: string) => void }) {
  const [mode, setMode] = useState<Settings['mode']>('fixed');
  const [levels, setLevels] = useState(tournament);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  function changeLevel(index: number, field: keyof Level, value: string) {
    setLevels((old) => old.map((level, position) => position === index ? { ...level, [field]: Number(value) } : level));
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const { data } = await roomRequest('', {
        name: form.get('name'),
        settings: {
          mode, stack: Number(form.get('stack')),
          levels: mode === 'fixed' ? [{ small: Number(form.get('small')), big: Number(form.get('big')), minutes: 1 }] : levels,
        },
      });
      if (!data.snapshot) throw new Error(data.error ?? 'Could not create the room.');
      const room = data.snapshot.room.code;
      if (data.recovery) saveRecovery(room, data.recovery);
      onSuccess(room, data.recovery);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not reach room storage.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="form" onSubmit={submit}>
    <label>Display name<input name="name" placeholder="Your name" maxLength={24} required autoComplete="nickname" /></label>
    <fieldset className="mode-picker"><legend>Game format</legend>
      <label><input type="radio" name="format" checked={mode === 'fixed'} onChange={() => setMode('fixed')} /> Fixed blinds</label>
      <label><input type="radio" name="format" checked={mode === 'tournament'} onChange={() => setMode('tournament')} /> Tournament</label>
    </fieldset>
    <label>Starting stack<input name="stack" type="number" min={1} max={1_000_000_000} required defaultValue={1000} /></label>
    {mode === 'fixed' ? <div className="input-row">
      <label>Small blind<input name="small" type="number" min={1} max={1_000_000_000} required defaultValue={10} /></label>
      <label>Big blind<input name="big" type="number" min={2} max={1_000_000_000} required defaultValue={20} /></label>
    </div> : <div className="levels">
      <h3>Blind schedule</h3>
      {levels.map((level, index) => <div key={index} className="level-row">
        <span className="level-number">{index + 1}</span>
        <label>Small<input type="number" min={1} max={1_000_000_000} value={level.small || ''} required onChange={(event) => changeLevel(index, 'small', event.target.value)} /></label>
        <label>Big<input type="number" min={2} max={1_000_000_000} value={level.big || ''} required onChange={(event) => changeLevel(index, 'big', event.target.value)} /></label>
        <label>Minutes<input type="number" min={1} max={720} value={level.minutes || ''} required onChange={(event) => changeLevel(index, 'minutes', event.target.value)} /></label>
        <button className="icon-button" type="button" aria-label={`Remove level ${index + 1}`} disabled={levels.length === 1} onClick={() => setLevels(levels.filter((_, position) => position !== index))}><X size={16} /></button>
      </div>)}
      <button type="button" className="text-button inline" disabled={levels.length === 20} onClick={() => {
        const last = levels.at(-1)!;
        setLevels([...levels, { small: Math.min(999_999_999, last.big), big: Math.min(1_000_000_000, last.big * 2), minutes: last.minutes }]);
      }}><Plus size={16} /> Add level</button>
      <p className="small">The final level stays active until the tournament ends.</p>
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="button primary" disabled={busy} type="submit">{busy ? 'Opening table…' : 'Create room'}<ArrowRight size={17} /></button>
  </form>;
}

export function RecoveryNotice({ code, onClose }: { code: string; onClose: () => void }) {
  return <Modal title="Save your seat" onClose={onClose}>
    <p className="muted">Keep this private recovery code somewhere safe. Use it with the room code to get back to your stack from another browser.</p>
    <input className="recovery-code" readOnly aria-label="Private recovery code" value={code} onFocus={(event) => event.target.select()} />
    <button className="button primary full" type="button" onClick={onClose}>Continue <ArrowRight size={17} /></button>
  </Modal>;
}

export function Landing() {
  const router = useRouter();
  const [dialog, setDialog] = useState<'create' | 'join' | null>(null);
  const [access, setAccess] = useState<{ room: string; recovery: string } | null>(null);
  function onSuccess(room: string, recovery?: string) {
    setDialog(null);
    if (recovery) setAccess({ room, recovery });
    else router.push(`/room/${room}`);
  }
  return <main className="shell home">
    <section className="hero">
      <div className="hero-copy">
        <p className="eyebrow"><Spade size={14} fill="currentColor" /> NO-LIMIT TEXAS HOLD’EM</p>
        <h1>Real cards.<br /><em>Digital chips.</em></h1>
        <p className="hero-description">Bring the deck. Felt handles the stacks, the blinds, and every pot.</p>
        <div className="hero-actions">
          <button className="button primary" onClick={() => setDialog('create')}>Create a room <ArrowRight size={19} /></button>
          <button className="button outline" onClick={() => setDialog('join')}>Join a room <ArrowDownRight size={17} /></button>
        </div>
      </div>
      <div className="hero-foot"><span><Users size={16} /> 2–10 players</span><span><Clock3 size={16} /> Fixed blinds or tournament</span></div>
    </section>

    <section className="home-options" aria-label="Get to the table">
      <button onClick={() => setDialog('create')} className="option-card"><span className="option-icon"><CirclePlus size={23} /></span><span><strong>Host a table</strong><small>Set the stacks and blinds, then share your room code.</small></span><ChevronRight className="option-arrow" size={20} /></button>
      <button onClick={() => setDialog('join')} className="option-card"><span className="option-icon"><LogIn size={22} /></span><span><strong>Take a seat</strong><small>Enter your room code to join from any browser.</small></span><ChevronRight className="option-arrow" size={20} /></button>
    </section>
    {dialog && <Modal title={dialog === 'create' ? 'Create a room' : 'Join a room'} onClose={() => setDialog(null)}>
      {dialog === 'create' ? <CreateForm onSuccess={onSuccess} /> : <SeatAccess onSuccess={onSuccess} />}
    </Modal>}
    {access && <RecoveryNotice code={access.recovery} onClose={() => router.push(`/room/${access.room}`)} />}
  </main>;
}
