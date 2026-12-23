import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * `EXPORT=1 npm run build:web` writes plain files to `apps/web/out` (no Node server needed), which is how a phone or laptop can serve the
 * app itself (see docs/phone-hosting.md). The normal build, used by Vercel, is unchanged.
 */
const exporting = process.env.EXPORT === '1';

// Names this build's offline cache (public/sw.js). Kept in the environment so every build worker sees the same value.
process.env.BUILD_STAMP ||= process.env.VERCEL_GIT_COMMIT_SHA || Date.now().toString(36);

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Do not rely on tsconfig "paths" alone: set the @/ alias explicitly so the build works wherever tsconfig is not read.
  webpack: (config) => {
    config.resolve.alias = { ...config.resolve.alias, '@': here };
    return config;
  },
  // The engine is shipped as TypeScript source, so Next has to compile it.
  transpilePackages: ['@lagos/engine'],
  reactStrictMode: true,
  // The Wi-Fi hosted copy is not the registered site, so it must not show AdSense ads.
  env: { NEXT_PUBLIC_STATIC_EXPORT: exporting ? '1' : '', NEXT_PUBLIC_BUILD_ID: process.env.BUILD_STAMP },
  ...(exporting
    ? { output: 'export' }
    : {
        // Rooms used to live at /room/ABC234. Old links keep working.
        async redirects() { return [{ source: '/room/:code', destination: '/room?code=:code', permanent: true }]; },
      }),
};
export default nextConfig;
