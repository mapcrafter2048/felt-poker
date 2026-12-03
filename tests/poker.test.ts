import assert from 'node:assert/strict';
import test from 'node:test';
import { addPlayer, applyCommand, createRoom, legalActions, levelAt, payoutPreview, potsFor, substantialAction } from '../lib/poker.ts';
import type { Command, Room, Settings } from '../lib/poker.ts';

const now = 1_000_000;
function roomFor(stacks: number[], mode: Settings['mode'] = 'fixed', small = 5, big = 10) {
  const room = createRoom('TEST42', 'A', 'A', { mode, stack: 100, levels: mode === 'fixed'
    ? [{ small, big, minutes: 1 }]
    : [{ small, big, minutes: 1 }, { small: small * 2, big: big * 2, minutes: 1 }] });
  for (const id of 'BCDEFGHIJ'.slice(0, stacks.length - 1)) addPlayer(room, id, id);
  room.players.forEach((seat, index) => { seat.stack = stacks[index]; });
  return room;
}

function command(room: Room, actor: string, action: Command, time = now) {
  applyCommand(room, actor, action, time);
}

function begin(room: Room, time = now) {
  command(room, 'A', { type: 'start' }, time);
  command(room, 'A', { type: 'dealt' }, time);
}

function move(room: Room, actor: string, action: 'fold' | 'call' | 'all-in' | 'check') {
  assert.equal(room.hand?.actor, actor);
  command(room, actor, { type: 'act', move: action });
}

function total(room: Room) {
  return room.players.reduce((sum, seat) => sum + seat.stack, 0)
    + (room.hand?.entries.reduce((sum, entry) => sum + entry.committed, 0) ?? 0);
}

test('five seats contribute to independent pots and odd chips follow the button', () => {
  const room = roomFor([100, 100, 200, 200, 100]);
  begin(room);
  move(room, 'D', 'all-in');
  move(room, 'E', 'call');
  move(room, 'A', 'call');
  move(room, 'B', 'fold');
  move(room, 'C', 'call');
  assert.equal(room.hand?.phase, 'runout');
  assert.equal(total(room), 700);
  command(room, 'A', { type: 'dealt' });
  assert.deepEqual(potsFor(room.hand!), [{ amount: 405, eligible: ['A', 'C', 'D', 'E'] }, { amount: 200, eligible: ['C', 'D'] }]);
  assert.throws(() => command(room, 'A', { type: 'award', winners: [['B'], ['C']] }), /eligible/);
  assert.deepEqual(payoutPreview(room, [['A', 'E'], ['C']]), [{ id: 'E', amount: 203 }, { id: 'A', amount: 202 }, { id: 'C', amount: 200 }]);
  command(room, 'A', { type: 'award', winners: [['A', 'E'], ['C']] });
  assert.equal(total(room), 700);
  begin(room);
  assert.deepEqual([room.hand?.button, room.hand?.smallSeat, room.hand?.bigSeat], [1, 2, 4]);
});

test('heads-up action, short big blind, uncalled return, and blind rotation', () => {
  const room = roomFor([100, 7]);
  begin(room);
  assert.equal(legalActions(room, 'A')?.call, 2);
  assert.deepEqual(legalActions(room, 'A')?.options, ['fold', 'call']);
  move(room, 'A', 'call');
  command(room, 'A', { type: 'dealt' });
  command(room, 'A', { type: 'award', winners: [['B']] });
  begin(room);
  assert.equal(room.hand?.button, 1);
  move(room, 'B', 'call');
  move(room, 'A', 'check');
  assert.equal(room.hand?.street, 'Flop');
  command(room, 'A', { type: 'dealt' });
  assert.equal(room.hand?.actor, 'A');
  command(room, 'A', { type: 'act', move: 'bet', amount: 10 });
  move(room, 'B', 'fold');
  assert.match(room.history[0].log.join(' '), /received 10 uncalled chips/);
  assert.equal(total(room), 107);
});

test('short big blind preserves the multiway bring-in and a short opening all-in has a full increment', () => {
  const room = roomFor([300, 300, 4, 15]);
  begin(room);
  assert.equal(legalActions(room, 'D')?.call, 10);
  assert.equal(legalActions(room, 'D')?.minimum, 20);
  move(room, 'D', 'call');
  move(room, 'A', 'call');
  move(room, 'B', 'call');
  command(room, 'A', { type: 'dealt' });
  move(room, 'B', 'check');
  move(room, 'D', 'all-in');
  assert.equal(legalActions(room, 'A')?.call, 5);
  assert.equal(legalActions(room, 'A')?.minimum, 15);
  move(room, 'A', 'call');
  assert.deepEqual(legalActions(room, 'B')?.options, ['fold', 'call']);
});

test('cumulative short all-ins reopen raising at a full increment to each player', () => {
  const other = roomFor([40, 300, 45, 50, 300]);
  begin(other);
  command(other, 'D', { type: 'act', move: 'raise', amount: 40 });
  move(other, 'E', 'call');
  move(other, 'A', 'all-in');
  move(other, 'B', 'call');
  move(other, 'C', 'all-in');
  assert.throws(() => command(other, 'D', { type: 'act', move: 'all-in' }), /unavailable/);
  move(other, 'D', 'call');
  assert.equal(legalActions(other, 'E')?.options.includes('raise'), false);
  assert.throws(() => command(other, 'E', { type: 'act', move: 'all-in' }), /unavailable/);

  const reopened = roomFor([55, 300, 70, 300, 300]);
  begin(reopened);
  command(reopened, 'D', { type: 'act', move: 'raise', amount: 40 });
  move(reopened, 'E', 'call');
  move(reopened, 'A', 'all-in');
  move(reopened, 'B', 'call');
  move(reopened, 'C', 'all-in');
  assert.equal(legalActions(reopened, 'D')?.minimum, 100);
  assert.equal(legalActions(reopened, 'D')?.options.includes('raise'), true);
  move(reopened, 'D', 'call');
  assert.equal(legalActions(reopened, 'E')?.options.includes('raise'), true);
  move(reopened, 'E', 'call');
  assert.equal(legalActions(reopened, 'B')?.options.includes('raise'), false);
});

test('tournament dead blinds and exact redeal preserve positions and the level', () => {
  const room = roomFor([100, 5, 100, 100], 'tournament');
  begin(room);
  move(room, 'D', 'fold');
  move(room, 'A', 'fold');
  assert.equal(room.hand?.phase, 'runout');
  command(room, 'A', { type: 'dealt' });
  command(room, 'A', { type: 'award', winners: [['C']] });
  assert.deepEqual(levelAt(room, now + 60_000), { index: 1, endsAt: null });
  begin(room, now + 60_000);
  assert.deepEqual([room.hand?.button, room.hand?.smallSeat, room.hand?.bigSeat, room.hand?.level], [1, 2, 3, 1]);
  assert.throws(() => addPlayer(room, 'E', 'E'));
  command(room, 'A', { type: 'misdeal' });
  assert.equal(total(room), 305);
  begin(room, now + 120_000);
  assert.deepEqual([room.hand?.number, room.hand?.button, room.hand?.level], [2, 1, 1]);
  move(room, 'A', 'call');
  move(room, 'C', 'call');
  assert.equal(substantialAction(room.hand!), true);
  assert.throws(() => command(room, 'A', { type: 'misdeal' }), /substantial/);
  command(room, 'A', { type: 'fouled' });
  assert.equal(total(room), 305);
});

test('table stacks stay constant across many generated legal games', () => {
  let seed = 718;
  function rand(n: number) {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    return seed % n;
  }
  for (let iteration = 0; iteration < 350; iteration++) {
    const stacks = Array.from({ length: 2 + rand(9) }, () => 1 + rand(350));
    const room = roomFor(stacks);
    command(room, 'A', { type: 'start' });
    const original = stacks.reduce((sum, stack) => sum + stack, 0);
    let actions = 0;
    while (room.hand) {
      assert.ok(++actions < 250, 'legal actions must bring a hand to an end');
      switch (room.hand.phase) {
        case 'deal':
        case 'runout':
          command(room, 'A', { type: 'dealt' });
          break;
        case 'bet': {
          const id = room.hand.actor!;
          const legal = legalActions(room, id)!;
          const choice = legal.options[rand(legal.options.length)];
          command(room, id, { type: 'act', move: choice, amount: legal.minimum });
          break;
        }
        case 'showdown': {
          const pots = potsFor(room.hand);
          assert(pots.every((pot) => pot.eligible.length));
          command(room, 'A', { type: 'award', winners: pots.map((pot) => pot.eligible.filter((_, index) => index === 0 || rand(2) === 1)) });
          break;
        }
      }
      assert.equal(total(room), original);
      assert(room.players.every((seat) => seat.stack >= 0));
    }
  }
});

test('late seats in fixed-blind games need host approval between hands', () => {
  const room = roomFor([100, 100]);
  begin(room);
  assert.throws(() => addPlayer(room, 'C', 'C'), /between/);
  move(room, 'A', 'fold');
  addPlayer(room, 'C', 'C');
  assert.equal(room.players[2].stack, 0);
  assert.equal(room.players[2].waiting, true);
  assert.throws(() => command(room, 'C', { type: 'approve', id: 'C' }), /host/);
  command(room, 'A', { type: 'approve', id: 'C' });
  assert.equal(room.players[2].stack, 100);
  begin(room);
  assert.equal(room.hand?.entries.length, 3);
  assert.equal(total(room), 300);
});
