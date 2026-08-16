import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ffmpeg-static/fluent-ffmpeg resolve their binary path via __dirname at
  // require-time; bundling them rewrites __dirname and breaks that lookup.
  // Keeping them external makes Next require() them natively at runtime.
  serverExternalPackages: ["ffmpeg-static", "fluent-ffmpeg"],
  images: {
    // Only our own static placeholder SVGs under /public use this — user
    // uploads are restricted to raster formats (jpg/png/webp/gif) in
    // src/lib/player/storage.ts, so this doesn't expose SVG upload/render.
    dangerouslyAllowSVG: true,
    remotePatterns: process.env.BUNNY_PULL_ZONE_HOSTNAME
      ? [{ protocol: "https", hostname: process.env.BUNNY_PULL_ZONE_HOSTNAME }]
      : [],
  },
};

export default nextConfig;
