import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  serverExternalPackages: ['unpdf', 'mammoth'],
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
};

export default nextConfig;
