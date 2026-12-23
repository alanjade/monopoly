import type { MetadataRoute } from 'next';

export const dynamic = 'force-static'; // needed by the static export

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Lagos Tycoon',
    short_name: 'Lagos Tycoon',
    description: 'Board games you can play with or without internet.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0A1D15',
    theme_color: '#0F2A1F',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
