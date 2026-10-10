import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // @tb/core e @tb/db exportam TypeScript direto (sem build): o Next transpila.
  transpilePackages: ['@tb/core', '@tb/db'],
  // node:sqlite (usado por @tb/db) e builtin do Node 24; route handlers rodam com runtime 'nodejs'.
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
