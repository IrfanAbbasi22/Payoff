import type { NextConfig } from 'next';

/**
 * Payoff is a static, client-only app: the build is plain HTML/CSS/JS in
 * `out/`, servable from any static host (GitHub Pages, Netlify, Vercel…).
 * Data lives in the browser and in the user's Google Drive, never on a server.
 *
 * PAYOFF_BASE_PATH: the sub-path the site is served from, e.g. "/Payoff" for
 * https://<user>.github.io/Payoff/ (set by the Pages workflow). Empty locally.
 */
const basePath = process.env.PAYOFF_BASE_PATH ?? '';

const nextConfig: NextConfig = {
  output: 'export',
  basePath,
  // `/loans` is emitted as `/loans/index.html`, which every static host serves.
  trailingSlash: true,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_BASE_PATH: basePath, NEXT_PUBLIC_APP_VERSION: process.env.npm_package_version ?? '' },
  reactStrictMode: true,
};

export default nextConfig;
