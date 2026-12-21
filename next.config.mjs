import withPWAInit from 'next-pwa';

const withPWA = withPWAInit({
  dest: 'public',
  disable: process.env.NODE_ENV === 'development',
  // The app registers its own /service-worker.js in layout.js; auto-registering
  // next-pwa's sw.js as well would make two workers fight over the same scope
  register: false,
  skipWaiting: true,
});
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
};

export default withPWA(nextConfig);

import('@opennextjs/cloudflare').then(m => m.initOpenNextCloudflareForDev());
