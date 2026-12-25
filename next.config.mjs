/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: { unoptimized: true }, // unused; also turns off /_next/image, which has known security holes
  output: 'standalone', // the production image copies only what the server needs
  experimental: {
    typedRoutes: false,
  },
};
export default nextConfig;
