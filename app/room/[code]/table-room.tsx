'use client';

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, CircleHelp, Clock3, Coins, Copy, History, Radio, Settings2, Spade, Trophy, Users, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { Modal, RecoveryNotice, SeatAccess } from '../../landing';
import { formatChips, readRecovery, requestId, roomRequest } from '../../../lib/client';
import { levelAt, payoutPreview, potsFor, substantialAction } from '../../../lib/poker';
import type { Command, Level, Move, Room } from '../../../lib/poker';
import type { Snapshot } from '../../../lib/protocol';

const labels: Record<Move, string> = { fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise', 'all-in': 'All-in' };

function timeLabel(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function useClock(enabled: boolean) {
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const update = () => setTime(Date.now());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [enabled]);
  return time;
}

function Table({ room, viewer, blinds }: { room: Room; viewer: string; blinds: Level }) {
  const { hand, players } = room;
  const pot = hand?.entries.reduce((total, entry) => total + entry.committed, 0) ?? 0;
  const viewerIndex = players.findIndex((seat) => seat.id === viewer);
  const ordered = players.slice(viewerIndex).concat(players.slice(0, viewerIndex));
  return <div className="table-scene">
    <div className="felt-surface" aria-hidden="true" />
    <div className="table-center">
      <Spade size={24} fill="currentColor" />
      <span className="eyebrow">{hand ? hand.phase === 'showdown' ? 'Showdown' : hand.street : room.winner ? 'Tournament complete' : 'Between hands'}</span>
      <strong>{hand ? formatChips(pot) : `${formatChips(blinds.small)} / ${formatChips(blinds.big)}`}</strong>
      <span className="small">{hand ? 'Total pot' : 'Small / big blind'}</span>
    </div>
    <ol className="seats" aria-label="Poker seats">
      {ordered.map((seat, position) => {
        const original = players.findIndex((entry) => entry.id === seat.id);
        const angle = Math.PI / 2 - position * 2 * Math.PI / players.length;
        const x = 50 + Math.cos(angle) * 40;
        const y = 50 + Math.sin(angle) * 37;
        const entry = hand?.entries.find((item) => item.id === seat.id);
        const isActing = hand?.actor === seat.id;
        const seatTags = [];
        if (hand?.button === original) seatTags.push('D');
        if (hand?.smallSeat === original && entry) seatTags.push('SB');
        if (hand?.bigSeat === original) seatTags.push('BB');
        return <li key={seat.id} className={`seat${isActing ? ' acting' : ''}${entry?.folded ? ' folded' : ''}`}
          style={{ '--seat-x': `${x}%`, '--seat-y': `${y}%` } as CSSProperties}>
          <div className="seat-avatar" aria-hidden="true">{Array.from(seat.name)[0]?.toUpperCase()}</div>
          <div className="seat-person"><strong>{seat.name}{seat.id === viewer && <small> (you)</small>}</strong><span>{formatChips(seat.stack)} chips</span></div>
          <div className="seat-meta">
            {seatTags.map((tag) => <span className="seat-tag" key={tag} title={tag === 'D' ? 'Dealer button' : tag === 'SB' ? 'Small blind' : 'Big blind'}>{tag}</span>)}
            {entry?.folded && <span className="seat-state">Folded</span>}
            {entry && !entry.folded && seat.stack === 0 && <span className="seat-state">All-in</span>}
            {seat.sittingOut && <span className="seat-state">Sitting out</span>}
            {seat.waiting && <span className="seat-state">Awaiting host</span>}
            {!entry && !seat.sittingOut && !seat.waiting && seat.stack === 0 && <span className="seat-state">{room.settings.mode === 'tournament' ? 'Eliminated' : 'Out of chips'}</span>}
            {!!entry?.street && <span className="seat-state">In: {formatChips(entry.street)}</span>}
          </div>
        </li>;
      })}
    </ol>
  </div>;
}

function Payout({ room, host, disabled, send }: { room: Room; host: boolean; disabled: boolean; send: (command: Command) => void }) {
  const pots = potsFor(room.hand!);
  const [winners, setWinners] = useState(() => pots.map((pot) => pot.eligible.length === 1 ? pot.eligible : []));
  const [review, setReview] = useState(false);
  const ready = winners.every((selection) => selection.length > 0);
  const name = (id: string) => room.players.find((seat) => seat.id === id)?.name;
  const preview = review && ready ? payoutPreview(room, winners) : [];
  return <div className="payout">
    <div><h2>Showdown</h2><p className="muted">{host ? 'Compare the physical cards, then select the winner or tied winners of each pot.' : 'Compare the physical cards. The host confirms the payouts.'}</p></div>
    {pots.map((pot, index) => <fieldset className="pot-card" key={index}>
      <legend>{index === 0 ? 'Main pot' : `Side pot ${index}`} · {formatChips(pot.amount)}</legend>
      {host ? <div className="pot-options">{pot.eligible.map((id) => <label key={id}>
        <input type="checkbox" checked={winners[index].includes(id)} disabled={disabled || review || pot.eligible.length === 1} onChange={() => {
          setWinners((previous) => previous.map((selection, position) => position !== index ? selection : selection.includes(id) ? selection.filter((value) => value !== id) : [...selection, id]));
        }} /> {name(id)}
      </label>)}</div> : <p className="small">Eligible · {pot.eligible.map(name).join(', ')}</p>}
    </fieldset>)}
    {host && (review ? <div className="payout-review">
      <ul>{preview.map((award) => <li key={award.id}><span>{name(award.id)}</span><strong>+{formatChips(award.amount)}</strong></li>)}</ul>
      <div className="action-row"><button className="button outline" onClick={() => setReview(false)}>Edit winners</button><button className="button primary" disabled={disabled || !ready} onClick={() => send({ type: 'award', winners })}>Confirm payout <Check size={17} /></button></div>
    </div> : <button className="button primary" disabled={disabled || !ready} onClick={() => setReview(true)}>Review payout <ArrowRight size={17} /></button>)}
  </div>;
}

function BettingControls({ legal, disabled, send }: { legal: NonNullable<Snapshot['legal']>; disabled: boolean; send: (command: Command) => void }) {
  const [amount, setAmount] = useState(String(legal.minimum));
  const aggressive = legal.options.find((option) => option === 'bet' || option === 'raise');
  const steps = legal.options.filter((option) => option !== aggressive && option !== 'all-in');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (aggressive) send({ type: 'act', move: aggressive, amount: Number(amount) });
  }
  return <div className="betting">
    <div className="action-row">
      {steps.map((move) => <button key={move} className={`button ${move === 'fold' ? 'outline' : 'primary'}`} disabled={disabled} onClick={() => send({ type: 'act', move })}>{labels[move]}{move === 'call' && ` ${formatChips(legal.call)}`}</button>)}
      {legal.options.includes('all-in') && <button className="button outline all-in" disabled={disabled} onClick={() => send({ type: 'act', move: 'all-in' })}>All-in</button>}
    </div>
    {aggressive && <form className="raise-form" onSubmit={submit}>
      <label className="sr-only" htmlFor="raise-total">{aggressive === 'raise' ? 'Raise to' : 'Bet amount'}</label>
      <input id="raise-total" type="number" inputMode="numeric" value={amount} min={legal.minimum} max={legal.maximum} required disabled={disabled} onChange={(event) => setAmount(event.target.value)} />
      <button type="submit" className="button outline" disabled={disabled}>{aggressive === 'raise' ? 'Raise to' : 'Bet'} <ArrowRight size={16} /></button>
    </form>}
  </div>;
}

type Confirmation = { title: string; text: string; button: string; command: Command };

export function TableRoom({ code }: { code: string }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const current = useRef<Snapshot | null>(null);
  const [access, setAccess] = useState<'loading' | 'join' | 'missing' | 'room'>('loading');
  const [generation, setGeneration] = useState(0);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState('');
  const [recovery, setRecovery] = useState('');
  const [copied, setCopied] = useState(false);
  const [topUp, setTopUp] = useState('');
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const offset = useRef(0);
  const ticking = useClock(snapshot?.room.settings.mode === 'tournament' && snapshot.room.startedAt !== null);

  function accept(next: Snapshot) {
    if (current.current && next.version < current.current.version) return;
    current.current = next;
    offset.current = next.serverNow - Date.now();
    setSnapshot(next);
    setAccess('room');
    setStale(false);
  }

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | undefined;
    let running = false;
    let failures = 0;
    const poll = async () => {
      if (stopped || document.hidden || running) return;
      clearTimeout(timer);
      running = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 10_000);
      let terminal = false;
      try {
        const last = current.current;
        const response = await roomRequest(`/${encodeURIComponent(code)}${last ? `?since=${last.version}` : ''}`, undefined, controller.signal);
        if (stopped) return;
        if (response.status === 401 || response.status === 404) {
          current.current = null;
          setSnapshot(null);
          setAccess(response.status === 401 ? 'join' : 'missing');
          terminal = true;
        } else if (response.status === 204) {
          setStale(false);
          failures = 0;
        } else if (response.data.snapshot) {
          accept(response.data.snapshot);
          failures = 0;
        } else {
          throw new Error(response.data.error);
        }
      } catch {
        if (!stopped) {
          setStale(true);
          failures++;
        }
      } finally {
        clearTimeout(timeout);
        running = false;
        if (!stopped && !terminal) {
          const live = current.current?.room.hand;
          const delay = failures ? Math.min(2000 * 2 ** (failures - 1), 15_000) : live ? 2000 : 5000;
          timer = setTimeout(poll, delay);
        }
      }
    };
    const focus = () => {
      clearTimeout(timer);
      if (!document.hidden) void poll();
    };
    const offline = () => setStale(true);
    document.addEventListener('visibilitychange', focus);
    window.addEventListener('online', focus);
    window.addEventListener('offline', offline);
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener('visibilitychange', focus);
      window.removeEventListener('online', focus);
      window.removeEventListener('offline', offline);
    };
  }, [code, generation]);

  async function send(command: Command) {
    if (!current.current || sending.current || stale) return false;
    sending.current = true;
    setBusy(true);
    setError('');
    const body = { version: current.current.version, requestId: requestId(), command };
    const path = `/${encodeURIComponent(code)}/commands`;
    try {
      const response = await roomRequest(path, body).catch(() => roomRequest(path, body));
      if (response.data.snapshot) accept(response.data.snapshot);
      if (!response.ok) {
        setError(response.data.error ?? 'The table could not apply that action.');
        if (response.status === 401) {
          current.current = null;
          setSnapshot(null);
          setAccess('join');
        } else if (response.status >= 500) setStale(true);
      }
      return response.ok;
    } catch {
      setError('Connection interrupted. Check the table before submitting again.');
      setStale(true);
      return false;
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  async function invite() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/room/${code}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setError(`Share room code ${code} with your players.`);
    }
  }

  if (!snapshot) return <main className="shell room-access">
    <Link className="back-link" href="/"><ArrowLeft size={16} /> Home</Link>
    <section className="panel access-card">
      <span className="option-icon"><Spade size={23} fill="currentColor" /></span>
      <p className="eyebrow">ROOM {code}</p>
      {access === 'join' ? <>
        <h1>Take a seat.</h1>
        <SeatAccess code={code} onSuccess={(_, key) => {
          setError('');
          setAccess('loading');
          setGeneration((value) => value + 1);
          if (key) setRecovery(key);
        }} />
      </> : access === 'missing' ? <><h1>Room unavailable.</h1><p className="muted">Check the invite link or ask your host for the room code.</p><Link className="button outline" href="/">Back to home</Link></>
        : <><h1>{stale ? 'Reconnecting…' : 'Opening the table…'}</h1><p className="muted" role="status">{stale ? 'Waiting for room storage.' : 'Checking your seat.'}</p></>}
    </section>
  </main>;

  const { room, viewer, legal } = snapshot;
  const { hand, players } = room;
  const host = room.host === viewer;
  const awaiting = players.find((seat) => seat.id === viewer)?.waiting;
  const acting = players.find((seat) => seat.id === hand?.actor);
  const winner = players.find((seat) => seat.id === room.winner);
  const canStart = !!room.redeal || players.filter((seat) => seat.stack && !seat.sittingOut).length >= 2;
  const disabled = busy || stale;
  const currentLevel = levelAt(room, ticking ? ticking + offset.current : snapshot.serverNow);
  const liveLevel = hand?.level ?? room.redeal?.level ?? currentLevel.index;
  const blinds = room.settings.levels[liveLevel];
  const latest = room.history[0];
  const title = winner ? `${winner.name} wins the tournament` : !hand ? room.redeal ? 'Ready to redeal' : room.startedAt === null ? canStart ? 'Ready to start' : 'Waiting for players' : 'Ready for the next hand'
    : hand.phase === 'bet' ? legal ? 'Your turn' : `Waiting for ${acting?.name ?? 'the next player'}`
    : hand.phase === 'runout' ? 'Deal the remaining board' : `Deal ${hand.street === 'Preflop' ? 'the hole cards' : `the ${hand.street.toLowerCase()}`}`;

  return <main className="shell room-page">
    <div className="room-title">
      <div><p className="eyebrow room-eyebrow"><span className="status-dot" /> {room.settings.mode === 'tournament' ? 'TOURNAMENT' : 'FIXED BLINDS'}</p><h1>Table <span>{code}</span></h1></div>
      <button className="button outline" onClick={invite}>{copied ? <Check size={17} /> : <Copy size={16} />}{copied ? 'Link copied' : 'Copy invite'}</button>
    </div>
    <div className="room-layout">
      <section className="panel table-panel" aria-label="Live table">
        <div className="table-toolbar">
          <span><Users size={16} /> {players.length} {players.length === 1 ? 'player' : 'players'}</span>
          <span><Coins size={16} /> {formatChips(blinds.small)} / {formatChips(blinds.big)}</span>
          <span className={stale ? 'connection unavailable' : 'connection'}>{stale ? <WifiOff size={15} /> : <Radio size={15} />}{stale ? 'Reconnecting' : 'In sync'}</span>
        </div>
        <Table room={room} viewer={viewer} blinds={blinds} />
        <div className={`table-actions${legal ? ' sticky-actions' : ''}`}>
          {error && <p className="form-error" role="alert">{error}</p>}
          {hand?.phase === 'showdown' ? <Payout key={hand.number} room={room} host={host} disabled={disabled} send={send} /> : <>
            <div className="action-heading">
              {winner && <Trophy size={23} />}
              <div><h2 aria-live="polite">{awaiting ? 'Waiting for host approval' : title}</h2>
                {awaiting && <p className="small">The host can approve your seat between hands.</p>}
                {!hand && !canStart && !winner && <p className="small">At least two funded players must be seated.</p>}
                {hand?.phase === 'runout' && <p className="small">Show the remaining hands and finish dealing the physical board.</p>}
                {hand?.phase === 'deal' && <p className="small">{host ? 'Confirm once the physical cards are ready.' : 'The host will open betting when the cards are ready.'}</p>}
              </div>
            </div>
            {!hand && host && !winner && <button className="button primary" disabled={disabled || !canStart} onClick={() => send({ type: 'start' })}>
              {room.redeal ? 'Redeal hand' : room.startedAt === null ? 'Start first hand' : 'Start next hand'} <ArrowRight size={17} />
            </button>}
            {host && (hand?.phase === 'deal' || hand?.phase === 'runout') && <button className="button primary" disabled={disabled} onClick={() => send({ type: 'dealt' })}>
              {hand.phase === 'runout' ? 'Board complete' : 'Cards dealt'} <Check size={17} />
            </button>}
            {legal && <BettingControls key={`${hand?.number}-${hand?.street}-${hand?.actions}-${legal.minimum}-${legal.maximum}`} legal={legal} disabled={disabled} send={send} />}
          </>}
        </div>
      </section>

      <aside className="room-sidebar">
        {room.settings.mode === 'tournament' && <section className="panel side-panel">
          <h2><Clock3 size={18} /> Blind levels</h2>
          <ol className="blind-list">{room.settings.levels.map((level, index) => <li className={index === liveLevel ? 'current' : ''} key={index}>
            <span>Level {index + 1}</span><strong>{formatChips(level.small)} / {formatChips(level.big)}</strong>
          </li>)}</ol>
          {currentLevel.endsAt && <p className="small">Next level in {timeLabel(Math.max(0, Math.ceil((currentLevel.endsAt - (ticking ? ticking + offset.current : snapshot.serverNow)) / 1000)))}</p>}
          {!!hand && currentLevel.index > hand.level && <p className="small">Level {currentLevel.index + 1} starts with the next new hand.</p>}
        </section>}
        {host && <details className="panel side-panel" open={room.startedAt === null ? true : undefined}>
          <summary><Settings2 size={18} /> Host controls</summary>
          {room.startedAt === null && <>
            <p className="small">Match this list to the clockwise order at your physical table.</p>
            <ol className="host-seats">{players.map((seat, index) => <li key={seat.id}>
              <span>{seat.name}</span>
              <button className="icon-button" aria-label={`Move ${seat.name} up`} disabled={disabled || index === 0} onClick={() => send({ type: 'reorder', id: seat.id, direction: -1 })}><ArrowUp size={16} /></button>
              <button className="icon-button" aria-label={`Move ${seat.name} down`} disabled={disabled || index === players.length - 1} onClick={() => send({ type: 'reorder', id: seat.id, direction: 1 })}><ArrowDown size={16} /></button>
              <button className={`seat-tag dealer-choice${room.firstDealer === seat.id ? ' selected' : ''}`} aria-label={`Choose ${seat.name} as first dealer`} aria-pressed={room.firstDealer === seat.id} disabled={disabled} onClick={() => send({ type: 'dealer', id: seat.id })}>D</button>
            </li>)}</ol>
          </>}
          {room.settings.mode === 'fixed' && !hand && !room.redeal && <ul className="management-list">{players.map((seat) => <li key={seat.id}>
            <span>{seat.name}</span>
            {seat.waiting ? <button className="text-button" disabled={disabled} onClick={() => send({ type: 'approve', id: seat.id })}>Approve seat</button> : <>
              <button className="text-button" disabled={disabled} onClick={() => send({ type: 'sit-out', id: seat.id })}>{seat.sittingOut ? 'Sit in' : 'Sit out'}</button>
              <button className="text-button" disabled={disabled} onClick={() => { setError(''); setTopUp(seat.id); }}>Top up</button>
            </>}
          </li>)}</ul>}
          {hand && <div className="host-rulings">
            {acting && acting.id !== viewer && <button className="text-button" disabled={disabled} onClick={() => setConfirmation({
              title: `Fold ${acting.name}’s hand?`, text: 'Use this ruling if the player is unavailable. Their committed chips stay in the pot.',
              button: 'Record fold', command: { type: 'host-fold', id: acting.id },
            })}>Fold for {acting.name}</button>}
            {hand.street === 'Preflop' && !substantialAction(hand) && <button className="text-button" disabled={disabled} onClick={() => setConfirmation({
              title: 'Declare a misdeal?', text: 'Restore the starting stacks and redeal with the same seats, dealer, and blinds.',
              button: 'Declare misdeal', command: { type: 'misdeal' },
            })}>Declare misdeal</button>}
            <button className="text-button" disabled={disabled} onClick={() => setConfirmation({
              title: 'Declare a fouled deck?', text: 'Use this ruling for a duplicate card or another invalid card. All wagers will be returned before redealing.',
              button: 'Declare fouled deck', command: { type: 'fouled' },
            })}>Declare fouled deck</button>
          </div>}
        </details>}
        <section className="panel side-panel">
          <h2><History size={18} /> {hand ? 'Hand activity' : 'Recent hands'}</h2>
          {hand ? <ul className="activity">{hand.log.slice(-8).reverse().map((line, index) => <li key={index}>{line}</li>)}</ul>
            : latest ? <div className="past-hands">{room.history.map((record, index) => <details key={`${record.number}-${index}`} open={index === 0 ? true : undefined}>
              <summary>Hand {record.number} · {record.result}</summary>
              <ul className="activity">{record.awards.map((award) => <li key={award.id}><span>{players.find((seat) => seat.id === award.id)?.name}</span><strong>+{formatChips(award.amount)}</strong></li>)}
                {!!record.log.length && <li className="hand-log"><details><summary>Actions</summary><ol>{record.log.map((line, lineIndex) => <li key={lineIndex}>{line}</li>)}</ol></details></li>}
              </ul>
            </details>)}</div> : <p className="small">Completed hands appear here.</p>}
        </section>
        <div className="room-links">
          <Link className="back-link" href="/rules" target="_blank"><CircleHelp size={16} /> Table rules</Link>
          <button className="text-button" onClick={() => {
            const stored = readRecovery(code);
            if (stored) setRecovery(stored);
            else setError('Use the private code shown when you joined to recover this seat.');
          }}>Recovery code</button>
        </div>
      </aside>
    </div>
    {recovery && <RecoveryNotice code={recovery} onClose={() => setRecovery('')} />}
    {topUp && <Modal title={`Top up ${players.find((seat) => seat.id === topUp)?.name ?? 'seat'}`} onClose={() => setTopUp('')}>
      <form className="form" onSubmit={async (event) => {
        event.preventDefault();
        const amount = Number(new FormData(event.currentTarget).get('chips'));
        if (await send({ type: 'top-up', id: topUp, amount })) setTopUp('');
      }}><label>Chips to add<input type="number" name="chips" min={1} max={1_000_000_000} required defaultValue={room.settings.stack} disabled={busy} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button primary" disabled={disabled}>Add chips <Coins size={17} /></button></form>
    </Modal>}
    {confirmation && <Modal title={confirmation.title} onClose={() => setConfirmation(null)}>
      <p className="muted">{confirmation.text}</p>
      <div className="action-row"><button className="button outline" onClick={() => setConfirmation(null)}>Cancel</button><button className="button primary" disabled={disabled} onClick={() => {
        void send(confirmation.command);
        setConfirmation(null);
      }}>{confirmation.button}</button></div>
    </Modal>}
  </main>;
}
