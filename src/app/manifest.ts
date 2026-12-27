import type { MetadataRoute } from 'next';
import { APP_NAME } from '@/lib/brand';

/** Lets people install ingeniousTrio as an app with its own window. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: 'One inbox for all your WhatsApp numbers',
    start_url: '/inbox',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#f2f2f1',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
