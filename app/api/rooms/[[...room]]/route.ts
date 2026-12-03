import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { addPlayer, applyCommand, createRoom, legalActions, RuleError } from '../../../../lib/poker';
import { accessInput, commandInput, createInput } from '../../../../lib/protocol';
import type { Snapshot } from '../../../../lib/protocol';
import type { Room } from '../../../../lib/poker';
import { insertRoom, readRoom, readRoomView, updateRoom } from '../../../../lib/store';
import type { RoomState } from '../../../../lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ room?: string[] }> };
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const cookieName = (code: string) => `felt_${code}`;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(24).toString('base64url');
const headers = { 'Cache-Control': 'private, no-store' };

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers });
}

function snapshot(room: Room, version: number, viewer: string): Snapshot {
  return { room, version, viewer, serverNow: Date.now(), legal: legalActions(room, viewer) };
}

function authenticated(request: NextRequest, code: string, state: RoomState) {
  const raw = request.cookies.get(cookieName(code))?.value;
  if (!raw) return null;
  const hash = digest(raw);
  return state.credentials.find((entry) => entry.session === hash)?.id ?? null;
}

function withSession(request: NextRequest, data: Snapshot, session: string, recovery?: string) {
  const response = NextResponse.json({ snapshot: data, recovery }, { headers });
  response.cookies.set(cookieName(data.room.code), session, {
    httpOnly: true, secure: request.nextUrl.protocol === 'https:' || Boolean(process.env.VERCEL),
    sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}

function codeValid(code: string) {
  return code.length === 6 && [...code].every((letter) => alphabet.includes(letter));
}

async function body(request: NextRequest) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new RuleError('Send a JSON request.');
  if (Number(request.headers.get('content-length')) > 8192) throw new RuleError('The request is too large.');
  const raw = await request.text();
  if (raw.length > 8192) throw new RuleError('The request is too large.');
  return JSON.parse(raw) as unknown;
}

function failure(cause: unknown) {
  if (cause instanceof ZodError) return error(cause.issues[0]?.message ?? 'Invalid request.', 400);
  if (cause instanceof RuleError || cause instanceof SyntaxError) return error(cause.message, 400);
  console.error('Room request failed:', cause instanceof Error ? cause.message : cause);
  return error('Room storage is temporarily unavailable. Try again shortly.', 503);
}

export async function GET(request: NextRequest, context: Context) {
  try {
    const [code = '', extra] = (await context.params).room ?? [];
    if (extra || !codeValid(code)) return error('Room not found.', 404);
    const session = request.cookies.get(cookieName(code))?.value;
    const view = await readRoomView(code, session ? digest(session) : '', request.nextUrl.searchParams.get('since'));
    if (!view) return error('Room not found. Check the room code.', 404);
    if (!view.viewer) return error('Join this room or recover your seat.', 401);
    if (!view.room) return new NextResponse(null, { status: 204, headers });
    return NextResponse.json({ snapshot: snapshot(view.room, view.version, view.viewer) }, { headers });
  } catch (cause) {
    return failure(cause);
  }
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const origin = request.headers.get('origin');
    if (origin && new URL(origin).host !== (request.headers.get('host') ?? request.nextUrl.host)) return error('Use this site to submit a room action.', 403);
    const [code = '', resource, extra] = (await context.params).room ?? [];
    const input = await body(request);
    if (!code) {
      const data = createInput.parse(input);
      const id = randomUUID();
      const session = token();
      const recovery = token();
      for (let attempt = 0; attempt < 6; attempt++) {
        const newCode = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
        const state: RoomState = {
          room: createRoom(newCode, id, data.name, data.settings),
          credentials: [{ id, session: digest(session), recovery: digest(recovery) }], receipts: [],
        };
        if (await insertRoom(newCode, state)) return withSession(request, snapshot(state.room, 1, id), session, recovery);
      }
      return error('Could not reserve a room code. Try again.', 503);
    }
    if (extra || !codeValid(code)) return error('Room not found.', 404);
    if (!resource) {
      const access = accessInput.parse(input);
      for (let attempt = 0; attempt < 5; attempt++) {
        const row = await readRoom(code);
        if (!row) return error('Room not found. Check the room code.', 404);
        const { state, version } = row;
        const current = authenticated(request, code, state);
        if (access.type === 'join' && current) return NextResponse.json({ snapshot: snapshot(state.room, version, current) }, { headers });
        const session = token();
        let recovery: string | undefined;
        let id: string;
        if (access.type === 'recover') {
          const key = digest(access.recovery);
          const seat = state.credentials.find((entry) => entry.recovery === key);
          if (!seat) return error('That recovery code does not match a seat in this room.', 403);
          seat.session = digest(session);
          id = seat.id;
        } else {
          id = randomUUID();
          recovery = token();
          addPlayer(state.room, id, access.name);
          state.credentials.push({ id, session: digest(session), recovery: digest(recovery) });
        }
        if (await updateRoom(code, version, state)) return withSession(request, snapshot(state.room, version + 1, id), session, recovery);
      }
      return error('The room changed while you were joining. Try again.', 409);
    }
    if (resource !== 'commands') return error('Room action not found.', 404);
    const data = commandInput.parse(input);
    for (let attempt = 0; attempt < 3; attempt++) {
      const row = await readRoom(code);
      if (!row) return error('Room not found.', 404);
      const { state, version } = row;
      const viewer = authenticated(request, code, state);
      if (!viewer) return error('Recover your seat before continuing.', 401);
      const receipt = `${viewer}:${data.requestId}`;
      if (state.receipts.includes(receipt)) return NextResponse.json({ snapshot: snapshot(state.room, version, viewer) }, { headers });
      if (data.version !== version) return NextResponse.json({
        error: 'The table changed. Review the current action and try again.', snapshot: snapshot(state.room, version, viewer),
      }, { status: 409, headers });
      applyCommand(state.room, viewer, data.command, Date.now());
      state.receipts = [...state.receipts.slice(-127), receipt];
      if (await updateRoom(code, version, state)) return NextResponse.json({ snapshot: snapshot(state.room, version + 1, viewer) }, { headers });
    }
    return error('The table is busy. Refresh and try again.', 409);
  } catch (cause) {
    return failure(cause);
  }
}
