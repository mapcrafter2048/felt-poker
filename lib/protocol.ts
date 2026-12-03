import { z } from 'zod';
import { maxChips } from './poker';
import type { legalActions, Room, Command } from './poker';

export type Snapshot = { room: Room; viewer: string; version: number; serverNow: number; legal: ReturnType<typeof legalActions> };
const chips = z.number().int().min(1).max(maxChips);
const id = z.uuid();
const name = z.string().trim().min(1).max(24).regex(/^[^\p{C}]+$/u, 'Enter a name without control characters.');
const level = z.object({ small: chips, big: chips, minutes: z.number().int().min(1).max(720) }).refine((entry) => entry.small < entry.big, 'The small blind must be less than the big blind.');
const settings = z.object({ mode: z.enum(['fixed', 'tournament']), stack: chips, levels: z.array(level).min(1).max(20) })
  .refine(({ mode, levels }) => mode !== 'fixed' || levels.length === 1, 'Fixed blinds use one blind level.')
  .refine(({ levels }) => levels.every((entry, index) => index === 0 || entry.big > levels[index - 1].big && entry.small >= levels[index - 1].small), 'Tournament blinds must increase at each level.');
export const createInput = z.object({ name, settings });
export const accessInput = z.discriminatedUnion('type', [
  z.object({ type: z.literal('join'), name }),
  z.object({ type: z.literal('recover'), recovery: z.string().trim().regex(/^[A-Za-z0-9_-]{32}$/) }),
]);
const command: z.ZodType<Command> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('reorder'), id, direction: z.union([z.literal(-1), z.literal(1)]) }),
  z.object({ type: z.enum(['dealer', 'sit-out', 'host-fold', 'approve']), id }),
  z.object({ type: z.literal('top-up'), id, amount: chips }),
  z.object({ type: z.enum(['start', 'dealt', 'misdeal', 'fouled']) }),
  z.object({ type: z.literal('act'), move: z.enum(['fold', 'check', 'call', 'bet', 'raise', 'all-in']), amount: z.number().int().min(1).max(maxChips * 10).optional() }),
  z.object({ type: z.literal('award'), winners: z.array(z.array(id).min(1).max(10)).min(1).max(10) }),
]);
export const commandInput = z.object({ version: z.number().int().positive(), requestId: id, command });
