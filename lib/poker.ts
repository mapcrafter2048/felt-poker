export type Street = 'Preflop' | 'Flop' | 'Turn' | 'River';
export type Move = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all-in';
export type Level = { small: number; big: number; minutes: number };
export type Settings = { mode: 'fixed' | 'tournament'; stack: number; levels: Level[] };
export type Player = { id: string; name: string; stack: number; sittingOut: boolean; waiting?: boolean };
type Entry = { id: string; folded: boolean; committed: number; street: number; actedAt: number | null };
type Position = { button: number; smallSeat: number | null; bigSeat: number };
export type Pot = { amount: number; eligible: string[] };
export type Award = { id: string; amount: number };
export type Hand = Position & {
  number: number;
  level: number;
  street: Street;
  phase: 'deal' | 'bet' | 'runout' | 'showdown';
  actor: string | null;
  target: number;
  fullRaise: number;
  entries: Entry[];
  starting: Award[];
  actions: number;
  paidActions: number;
  returns: Award[];
  log: string[];
};
export type History = { number: number; result: string; awards: Award[]; log: string[] };
export type Room = {
  code: string; host: string; settings: Settings; players: Player[];
  startedAt: number | null; hand: Hand | null; last: Position | null;
  redeal: (Position & { level: number; number: number; ids: string[] }) | null;
  firstDealer: string; handNumber: number; winner: string | null; history: History[];
};

export type Command =
  | { type: 'reorder'; id: string; direction: -1 | 1 }
  | { type: 'dealer' | 'sit-out' | 'host-fold' | 'approve'; id: string }
  | { type: 'top-up'; id: string; amount: number }
  | { type: 'start' | 'dealt' | 'misdeal' | 'fouled' }
  | { type: 'act'; move: Move; amount?: number }
  | { type: 'award'; winners: string[][] };

export const streets: Street[] = ['Preflop', 'Flop', 'Turn', 'River'];
export const maxChips = 1_000_000_000;

export class RuleError extends Error {}

function requireRule(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RuleError(message);
}

function player(room: Room, id: string): Player {
  const result = room.players.find((seat) => seat.id === id);
  requireRule(result, 'That seat is unavailable.');
  return result;
}

function clockwise(room: Room, after: number, predicate: (id: string) => boolean): number | null {
  for (let offset = 1; offset <= room.players.length; offset++) {
    const index = (after + offset + room.players.length) % room.players.length;
    if (predicate(room.players[index].id)) return index;
  }
  return null;
}

export function levelAt(room: Room, now: number) {
  if (room.settings.mode === 'fixed' || room.startedAt === null) return { index: 0, endsAt: null };
  let endsAt = room.startedAt;
  for (const [index, level] of room.settings.levels.entries()) {
    endsAt += level.minutes * 60_000;
    if (index === room.settings.levels.length - 1) return { index, endsAt: null };
    if (now < endsAt) return { index, endsAt };
  }
  return { index: 0, endsAt: null };
}

export function createRoom(code: string, host: string, name: string, settings: Settings): Room {
  return {
    code, host, settings, players: [{ id: host, name, stack: settings.stack, sittingOut: false }],
    startedAt: null, hand: null, last: null, redeal: null, firstDealer: host,
    handNumber: 0, winner: null, history: [],
  };
}

export function addPlayer(room: Room, id: string, name: string) {
  requireRule(!room.hand && !room.redeal, 'Join this table between completed hands.');
  requireRule(room.startedAt === null || room.settings.mode === 'fixed', 'This tournament has already started.');
  requireRule(room.players.length < 10, 'All ten seats are taken.');
  requireRule(!room.players.some((seat) => seat.name.toLowerCase() === name.toLowerCase()), 'That name is already seated. Choose another name or recover your seat.');
  const waiting = room.startedAt !== null;
  room.players.push({ id, name, stack: waiting ? 0 : room.settings.stack, sittingOut: false, waiting });
}

function positions(room: Room, ids: string[]): Position {
  const next = (after: number) => clockwise(room, after, (id) => ids.includes(id))!;
  const first = room.players.findIndex((seat) => seat.id === room.firstDealer && ids.includes(seat.id));
  let button = first < 0 ? next(-1) : first;
  if (!room.last) {
    const smallSeat = ids.length === 2 ? button : next(button);
    return { button, smallSeat, bigSeat: next(smallSeat) };
  }
  if (ids.length === 2) {
    const bigSeat = next(room.last.bigSeat);
    button = next(bigSeat);
    return { button, smallSeat: button, bigSeat };
  }
  if (room.settings.mode === 'tournament') {
    // The big blind advances to the next live seat. Preserve the prior blind
    // positions even when they are empty so action still starts in the right place.
    return { button: room.last.smallSeat ?? room.last.button, smallSeat: room.last.bigSeat, bigSeat: next(room.last.bigSeat) };
  }
  button = next(room.last.button);
  const smallSeat = next(button);
  return { button, smallSeat, bigSeat: next(smallSeat) };
}

function pay(room: Room, entry: Entry, amount: number) {
  player(room, entry.id).stack -= amount;
  entry.committed += amount;
  entry.street += amount;
}

function start(room: Room, now: number) {
  requireRule(!room.hand && !room.winner, 'Finish the current hand before starting another.');
  const ids = room.redeal?.ids ?? room.players.filter((seat) => !seat.sittingOut && seat.stack > 0).map((seat) => seat.id);
  requireRule(ids.length >= 2, 'At least two funded seats are needed.');
  room.startedAt ??= now;
  const level = room.redeal?.level ?? levelAt(room, now).index;
  const number = room.redeal?.number ?? room.handNumber + 1;
  const position = room.redeal ?? positions(room, ids);
  const { button, smallSeat, bigSeat } = position;
  const blinds = room.settings.levels[level];
  const hand: Hand = {
    button, smallSeat, bigSeat, number, level, street: 'Preflop', phase: 'deal', actor: null,
    target: blinds.big, fullRaise: blinds.big,
    entries: ids.map((id) => ({ id, folded: false, committed: 0, street: 0, actedAt: null })),
    starting: ids.map((id) => ({ id, amount: player(room, id).stack })),
    actions: 0, paidActions: 0, returns: [], log: [],
  };
  for (const [index, amount, label] of [[smallSeat, blinds.small, 'small blind'], [bigSeat, blinds.big, 'big blind']] as const) {
    const seat = index === null ? undefined : room.players[index];
    const entry = hand.entries.find((candidate) => candidate.id === seat?.id);
    if (seat && entry) {
      const posted = Math.min(seat.stack, amount);
      pay(room, entry, posted);
      hand.log.push(`${seat.name} posted ${posted} ${label}`);
    }
  }
  room.hand = hand;
  room.handNumber = number;
  room.redeal = null;
}

function active(room: Room, hand: Hand) {
  return hand.entries.filter((entry) => !entry.folded && player(room, entry.id).stack > 0);
}

function owed(hand: Hand, entry: Entry, able: Entry[]) {
  // With no opponent left to wager, only actual live commitments can be matched.
  const target = able.length > 1 ? hand.target
    : Math.max(0, ...hand.entries.filter((other) => !other.folded && other.id !== entry.id).map((other) => other.street));
  return Math.max(0, target - entry.street);
}

export function legalActions(room: Room, id: string) {
  const hand = room.hand;
  if (!hand || hand.phase !== 'bet' || hand.actor !== id) return null;
  const entry = hand.entries.find((candidate) => candidate.id === id)!;
  const stack = player(room, id).stack;
  const able = active(room, hand);
  const toCall = owed(hand, entry, able);
  const mayRaise = able.length > 1 && (entry.actedAt === null || hand.target - entry.actedAt >= hand.fullRaise);
  const minimum = hand.target + hand.fullRaise;
  const maximum = stack + entry.street;
  const options: Move[] = ['fold', toCall > 0 ? 'call' : 'check'];
  if (mayRaise && maximum >= minimum) options.push(hand.target === 0 ? 'bet' : 'raise');
  if (stack > 0 && (stack <= toCall || mayRaise && maximum > hand.target)) options.push('all-in');
  return { options, call: Math.min(toCall, stack), minimum, maximum };
}

function returnUncalled(room: Room, hand: Hand) {
  const [first, second] = [...hand.entries].sort((a, b) => b.street - a.street);
  const excess = first.street - (second?.street ?? 0);
  if (excess <= 0) return;
  pay(room, first, -excess);
  hand.returns.push({ id: first.id, amount: excess });
  hand.log.push(`${player(room, first.id).name} received ${excess} uncalled chips`);
}

export function potsFor(hand: Hand): Pot[] {
  const levels = [...new Set(hand.entries.map((entry) => entry.committed))].filter(Boolean).sort((a, b) => a - b);
  const pots: Pot[] = [];
  let previous = 0;
  for (const level of levels) {
    const contributors = hand.entries.filter((entry) => entry.committed >= level);
    const eligible = contributors.filter((entry) => !entry.folded).map((entry) => entry.id);
    const amount = (level - previous) * contributors.length;
    const last = pots.at(-1);
    if (last && (eligible.length === 0 || last.eligible.join() === eligible.join())) last.amount += amount;
    else pots.push({ amount, eligible });
    previous = level;
  }
  return pots;
}

export function payoutPreview(room: Room, selections: string[][]): Award[] {
  const hand = room.hand;
  requireRule(hand?.phase === 'showdown', 'The hand has not reached showdown.');
  const pots = potsFor(hand);
  requireRule(selections.length === pots.length, 'Select a winner for each pot.');
  const clockwiseOrder = room.players.slice(hand.button + 1).concat(room.players.slice(0, hand.button + 1));
  const awards = new Map<string, number>();
  for (const [index, pot] of pots.entries()) {
    const selection = selections[index];
    requireRule(selection.length > 0 && new Set(selection).size === selection.length && selection.every((id) => pot.eligible.includes(id)),
      'Each pot needs at least one eligible winner.');
    const winners = clockwiseOrder.filter((seat) => selection.includes(seat.id));
    const share = Math.floor(pot.amount / winners.length);
    const remainder = pot.amount % winners.length;
    winners.forEach((seat, place) => awards.set(seat.id, (awards.get(seat.id) ?? 0) + share + (place < remainder ? 1 : 0)));
  }
  return [...awards].map(([id, amount]) => ({ id, amount }));
}

function record(room: Room, result: string, awards: Award[]) {
  const hand = room.hand!;
  room.history = [{ number: hand.number, result, awards, log: hand.log }, ...room.history].slice(0, 15);
}

function settle(room: Room, result: string, awards: Award[]) {
  const hand = room.hand!;
  for (const { id, amount } of awards) player(room, id).stack += amount;
  record(room, result, awards);
  room.last = { button: hand.button, smallSeat: hand.smallSeat, bigSeat: hand.bigSeat };
  room.hand = null;
  if (room.settings.mode === 'tournament') {
    const funded = room.players.filter((seat) => seat.stack > 0);
    if (funded.length === 1) room.winner = funded[0].id;
  }
}

function advance(room: Room, after: number) {
  const hand = room.hand!;
  const live = hand.entries.filter((entry) => !entry.folded);
  if (live.length === 1) {
    returnUncalled(room, hand);
    settle(room, 'Won uncontested', [{ id: live[0].id, amount: hand.entries.reduce((sum, entry) => sum + entry.committed, 0) }]);
    return;
  }
  const able = active(room, hand);
  const pending = able.filter((entry) => owed(hand, entry, able) > 0 || able.length > 1 && entry.actedAt === null);
  const next = clockwise(room, after, (id) => pending.some((entry) => entry.id === id));
  if (next !== null) {
    hand.actor = room.players[next].id;
    return;
  }
  hand.actor = null;
  returnUncalled(room, hand);
  if (hand.street === 'River') {
    hand.phase = 'showdown';
    return;
  }
  if (able.length < 2) {
    hand.phase = 'runout';
    return;
  }
  hand.street = streets[streets.indexOf(hand.street) + 1];
  hand.phase = 'deal';
  hand.target = 0;
  hand.fullRaise = room.settings.levels[hand.level].big;
  for (const entry of hand.entries) {
    entry.street = 0;
    entry.actedAt = null;
  }
}

function act(room: Room, id: string, move: Move, amount?: number, hostFold = false) {
  const hand = room.hand!;
  const legal = legalActions(room, id);
  requireRule(legal && legal.options.includes(move), 'That action is unavailable. Check whose turn it is.');
  const entry = hand.entries.find((candidate) => candidate.id === id)!;
  let chips = 0;
  if (move === 'fold') entry.folded = true;
  if (move === 'call') chips = legal.call;
  if (move === 'all-in') chips = player(room, id).stack;
  if (move === 'bet' || move === 'raise') {
    requireRule(Number.isSafeInteger(amount) && amount! >= legal.minimum && amount! <= legal.maximum,
      `Enter a total from ${legal.minimum} to ${legal.maximum}.`);
    chips = amount! - entry.street;
  }
  pay(room, entry, chips);
  if (entry.street > hand.target) {
    const increase = entry.street - hand.target;
    if (increase >= hand.fullRaise) hand.fullRaise = increase;
    hand.target = entry.street;
  }
  entry.actedAt = hand.target;
  hand.actions++;
  if (chips > 0) hand.paidActions++;
  const label: Record<Move, string> = { fold: 'folded', check: 'checked', call: 'called', bet: 'bet', raise: 'raised to', 'all-in': 'went all-in for' };
  const shown = move === 'raise' ? entry.street : chips;
  hand.log.push(`${player(room, id).name} ${label[move]}${chips ? ` ${shown}` : ''}${hostFold ? ' (host ruling)' : ''}`);
  advance(room, room.players.findIndex((seat) => seat.id === id));
}

export function substantialAction(hand: Hand) {
  return hand.actions >= 3 || hand.actions >= 2 && hand.paidActions > 0;
}

export function applyCommand(room: Room, actor: string, command: Command, now: number) {
  player(room, actor);
  if (command.type === 'act') {
    act(room, actor, command.move, command.amount);
    return;
  }
  requireRule(actor === room.host, 'Only the host can do that.');
  const hand = room.hand;
  switch (command.type) {
    case 'reorder': {
      requireRule(room.startedAt === null, 'Seat order locks when play begins.');
      const index = room.players.indexOf(player(room, command.id));
      const other = index + command.direction;
      requireRule(other >= 0 && other < room.players.length, 'That seat is already at the edge.');
      [room.players[index], room.players[other]] = [room.players[other], room.players[index]];
      break;
    }
    case 'dealer':
      requireRule(room.startedAt === null, 'Choose the first dealer before play starts.');
      room.firstDealer = player(room, command.id).id;
      break;
    case 'approve': {
      requireRule(room.settings.mode === 'fixed' && !hand && !room.redeal, 'Approve seats between completed fixed-blind hands.');
      const seat = player(room, command.id);
      requireRule(seat.waiting, 'This seat is already active.');
      requireRule(room.players.reduce((sum, other) => sum + other.stack, room.settings.stack) <= maxChips * 10, 'This table has reached its chip limit.');
      seat.waiting = false;
      seat.stack = room.settings.stack;
      break;
    }
    case 'sit-out': {
      requireRule(room.settings.mode === 'fixed' && !hand && !room.redeal, 'Change seating status between completed fixed-blind hands.');
      const seat = player(room, command.id);
      requireRule(!seat.waiting, 'Approve that seat first.');
      seat.sittingOut = !seat.sittingOut;
      break;
    }
    case 'top-up': {
      requireRule(room.settings.mode === 'fixed' && !hand && !room.redeal, 'Add chips between completed fixed-blind hands.');
      const seat = player(room, command.id);
      requireRule(!seat.waiting, 'Approve that seat first.');
      requireRule(Number.isSafeInteger(command.amount) && command.amount > 0 && seat.stack + command.amount <= maxChips, 'Enter a positive amount within the stack limit.');
      requireRule(room.players.reduce((sum, other) => sum + other.stack, command.amount) <= maxChips * 10, 'This table has reached its chip limit.');
      seat.stack += command.amount;
      break;
    }
    case 'start':
      start(room, now);
      break;
    case 'dealt':
      requireRule(hand && (hand.phase === 'deal' || hand.phase === 'runout'), 'The hand is not waiting for physical cards.');
      if (hand.phase === 'runout') {
        hand.street = 'River';
        hand.phase = 'showdown';
      } else {
        hand.phase = 'bet';
        advance(room, hand.street === 'Preflop' ? hand.bigSeat : hand.button);
      }
      break;
    case 'host-fold':
      act(room, command.id, 'fold', undefined, true);
      break;
    case 'award':
      settle(room, 'Showdown', payoutPreview(room, command.winners));
      break;
    case 'misdeal':
    case 'fouled':
      requireRule(hand, 'There is no unsettled hand.');
      requireRule(command.type === 'fouled' || !substantialAction(hand) && hand.street === 'Preflop',
        'A misdeal redeal is only available before substantial preflop action.');
      for (const { id, amount } of hand.starting) player(room, id).stack = amount;
      room.redeal = { button: hand.button, smallSeat: hand.smallSeat, bigSeat: hand.bigSeat, level: hand.level, number: hand.number, ids: hand.entries.map((entry) => entry.id) };
      record(room, command.type === 'misdeal' ? 'Misdeal · redeal' : 'Fouled deck · redeal', []);
      room.hand = null;
      break;
  }
}
