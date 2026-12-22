import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@investinder/api-client', '@investinder/contracts', '@investinder/tokens'],
  poweredByHeader: false,
};
export default config;
