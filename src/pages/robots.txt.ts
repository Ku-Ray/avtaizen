import { SITE } from '../site';
export const GET = () => new Response(`User-agent: *\nDisallow: /search\n\nSitemap: ${SITE.url}/sitemap-index.xml\n`);
