/** @type {import('next').NextConfig} */
const nextConfig = {
  // API runs separately — proxy in dev to avoid CORS
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"}/:path*`,
      },
    ]
  },
}

module.exports = nextConfig
