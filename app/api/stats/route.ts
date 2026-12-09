import { defaultDeps } from '@/app/api/_lib/default-deps';
import { statsHandler } from '@/app/api/_lib/handlers';

// Always computed from the store: the report changes whenever a game ends.
export const dynamic = 'force-dynamic';

export const GET = (req: Request) => statsHandler(req, defaultDeps);
