import assert from 'node:assert/strict';
import test from 'node:test';
import { addPlayer, applyCommand, createRoom, legalActions, levelAt, payoutPreview } from '../lib/poker.ts';
import type { Command, Room, Settings } from '../lib/poker.ts';

const now = 1_000_000;
function table(mode: Settings['mode'] = 'fixed', stack = 100) {
  const room = createRoom('TEST42', 'A', 'Alice', {
    mode, stack, levels: mode === 'fixed'
      ? [{ small: 5, big: 10, minutes: 1 }]
      : [{ small: 5, big: 10, minutes: 1 }, { small: 10, big: 20, minutes: 1 }],
  });
  addPlayer(room, 'B', 'Bob');
  return room;
}
function command(room: Room, actor: string, action: Command, time = now) {
  applyCommand(room, actor, action, time);
}
function begin(room: Room) {
  command(room, 'A', { type: 'start' });
  command(room, 'A', { type: 'dealt' });
}
function rejected(room: Room, actor: string, action: Command, message: RegExp) {
  const before = structuredClone(room);
  assert.throws(() => command(room, actor, action), message);
  assert.deepEqual(room, before, 'rejected commands must not mutate room state');
}
function allInShowdown(room: Room) {
  begin(room);
  command(room, 'A', { type: 'act', move: 'all-in' });
  command(room, 'B', { type: 'act', move: 'call' });
  assert.equal(room.hand?.phase, 'runout');
  command(room, 'A', { type: 'dealt' });
  assert.equal(room.hand?.phase, 'showdown');
}

test('non-host commands and out-of-turn actions preserve the room', () => {
  const room = table();
  rejected(room, 'B', { type: 'start' }, /Only the host/);
  rejected(room, 'B', { type: 'dealer', id: 'B' }, /Only the host/);
  rejected(room, 'B', { type: 'top-up', id: 'B', amount: 20 }, /Only the host/);
  begin(room);
  assert.equal(room.hand?.actor, 'A');
  rejected(room, 'B', { type: 'act', move: 'check' }, /unavailable/);
  rejected(room, 'B', { type: 'host-fold', id: 'A' }, /Only the host/);
  rejected(room, 'A', { type: 'top-up', id: 'A', amount: 20 }, /between/);
  rejected(room, 'A', { type: 'reorder', id: 'A', direction: 1 }, /locks/);
});

test('invalid raise totals never debit the stack or advance the actor', () => {
  const room = table();
  begin(room);
  const legal = legalActions(room, 'A')!;
  assert.equal(legal.minimum, 20);
  assert.equal(legal.maximum, 100);
  for (const amount of [undefined, NaN, 19, 20.5, 101]) {
    rejected(room, 'A', { type: 'act', move: 'raise', amount }, /Enter a total/);
  }
  command(room, 'A', { type: 'act', move: 'raise', amount: legal.minimum });
  assert.equal(room.players[0].stack, 80);
  assert.equal(room.hand?.actor, 'B');
  assert.equal(legalActions(room, 'B')?.call, 10);
});

test('showdown rejects missing, duplicate and unknown winners without settling', () => {
  const room = table();
  allInShowdown(room);
  rejected(room, 'A', { type: 'award', winners: [] }, /each pot/);
  rejected(room, 'A', { type: 'award', winners: [[]] }, /eligible/);
  rejected(room, 'A', { type: 'award', winners: [['A', 'A']] }, /eligible/);
  rejected(room, 'A', { type: 'award', winners: [['C']] }, /eligible/);
  rejected(room, 'B', { type: 'award', winners: [['B']] }, /Only the host/);
  const before = structuredClone(room);
  assert.deepEqual(payoutPreview(room, [['A', 'B']]), [
    { id: 'B', amount: 100 }, { id: 'A', amount: 100 },
  ]);
  assert.deepEqual(room, before, 'preview must be read-only');
  command(room, 'A', { type: 'award', winners: [['A', 'B']] });
  assert.deepEqual(room.players.map(seat => seat.stack), [100, 100]);
  assert.equal(room.hand, null);
  assert.equal(room.history.length, 1);
  rejected(room, 'A', { type: 'award', winners: [['A']] }, /showdown/);
});

test('tournament completion records the winner and prevents another hand', () => {
  const room = table('tournament');
  allInShowdown(room);
  command(room, 'A', { type: 'award', winners: [['B']] });
  assert.equal(room.winner, 'B');
  assert.deepEqual(room.players.map(seat => seat.stack), [0, 200]);
  assert.equal(room.hand, null);
  assert.deepEqual(room.history[0].awards, [{ id: 'B', amount: 200 }]);
  rejected(room, 'A', { type: 'start' }, /Finish the current hand/);
  rejected(room, 'A', { type: 'top-up', id: 'A', amount: 100 }, /fixed-blind/);
});

test('an active tournament hand retains its opening blind level', () => {
  const room = table('tournament');
  begin(room);
  assert.deepEqual(levelAt(room, now + 59_999), { index: 0, endsAt: now + 60_000 });
  assert.deepEqual(levelAt(room, now + 60_000), { index: 1, endsAt: null });
  command(room, 'A', { type: 'act', move: 'call' }, now + 60_000);
  command(room, 'B', { type: 'act', move: 'check' }, now + 60_000);
  command(room, 'A', { type: 'dealt' }, now + 60_000);
  assert.equal(room.hand?.level, 0);
  assert.equal(room.hand?.street, 'Flop');
  assert.equal(legalActions(room, 'B')?.minimum, 10);
  command(room, 'B', { type: 'act', move: 'fold' }, now + 60_000);
  command(room, 'A', { type: 'start' }, now + 60_000);
  assert.equal(room.hand?.level, 1);
  assert.equal(room.hand?.target, 20);
});
