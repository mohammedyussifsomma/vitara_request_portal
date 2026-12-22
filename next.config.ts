import type { NextConfig } from 'next';

const isStagingBuild = process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging';

const nextConfig: NextConfig = {
  output: 'export',
  images: {
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
  webpack: (config, { webpack }) => {
    // Sample data names real people and backlog items, so only Staging may ship it
    if (!isStagingBuild) {
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(
          /[\\/]domain[\\/](seedData|seedIssuesData)$/,
          (resource: { request: string }) => {
            resource.request = `${resource.request}.production`;
          }
        )
      );
    }
    return config;
  },
};

export default nextConfig;
