import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep the dev badge out of the demo screen recording.
  devIndicators: false,
  // The dev server only serves its scripts to localhost by default. Phones open /capture
  // through a tunnel or the laptop's LAN IP, so allow those hosts in dev.
  allowedDevOrigins: [
    "*.trycloudflare.com",
    "*.ngrok-free.app",
    "*.ngrok.app",
    "192.168.*.*",
    "10.*.*.*",
    "172.*.*.*",
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
