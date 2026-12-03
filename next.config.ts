import type { NextConfig } from 'next';

const config: NextConfig = {
  devIndicators: false,
  experimental: { useTypeScriptCli: false },
  turbopack: { root: process.cwd() },
};

export default config;
