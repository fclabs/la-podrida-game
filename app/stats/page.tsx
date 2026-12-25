import { StatsPage } from '@/app/_client/stats-page';

export default async function StatsRoute({
  searchParams,
}: {
  searchParams: Promise<{ players?: string | string[] }>;
}) {
  const players = Number((await searchParams).players);
  return <StatsPage players={Number.isInteger(players) && players > 0 ? players : undefined} />;
}
