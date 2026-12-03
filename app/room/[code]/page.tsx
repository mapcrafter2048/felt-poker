import type { Metadata } from 'next';
import { TableRoom } from './table-room';

export const metadata: Metadata = { title: 'Poker room', robots: { index: false, follow: false } };

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <TableRoom code={code.toUpperCase()} />;
}
