import type { NextConfig } from 'next';

// Optional sub-path to serve the app under (e.g. `/la-podrida` behind a shared reverse proxy).
// Build-time: it is baked into the bundle (see `app/_client/api.ts`). Empty = served at the root.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || undefined;

const nextConfig: NextConfig = {
  basePath,
  // Self-contained server bundle for the Docker image (`.next/standalone`); harmless on Vercel.
  output: process.env.DOCKER_BUILD ? 'standalone' : undefined,
  // Stop `next dev` from writing an untracked AGENTS.md into the repo root.
  agentRules: false,
  // Dev only: hosts (e.g. a LAN IP) allowed to load `/_next/` dev resources, comma-separated in
  // DEV_ALLOWED_ORIGINS. Next 16 blocks cross-origin dev requests by default. No effect on builds.
  allowedDevOrigins: process.env.DEV_ALLOWED_ORIGINS?.split(',').filter(Boolean) ?? [],
};

export default nextConfig;
