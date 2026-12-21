import type { MetadataRoute } from 'next';

/**
 * /robots.txt for every tenant host: the tenant app is crawlable; the Studio, the APIs, the embed
 * runtime (loader, panel), the design-system CDN and font routes are not pages. No sitemap exists yet.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/tenant-ds', '/chat-widget-customisation', '/api/', '/embed/', '/ds/', '/fonts/'] },
  };
}
