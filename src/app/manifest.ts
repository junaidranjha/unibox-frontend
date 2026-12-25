import type { MetadataRoute } from 'next';

/** Lets people install Unibox as an app with its own window. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Unibox',
    short_name: 'Unibox',
    description: 'One inbox for all your WhatsApp numbers',
    start_url: '/inbox',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#f2f2f1',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
