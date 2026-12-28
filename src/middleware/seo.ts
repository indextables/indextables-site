import { defineRouteMiddleware } from '@astrojs/starlight/route-data';

export const onRequest = defineRouteMiddleware(({ locals, url }) => {
  const { head, entry, siteTitle } = locals.starlightRoute;
  // @spec SITE-CONT-SEO-ARCH-001
  if (!url.pathname.startsWith('/0.5/')) return;

  const title = entry.data.title.includes('0.5.x') ? entry.data.title : `${entry.data.title} (0.5.x)`;
  const description = entry.data.description ?? '';
  for (const tag of head) {
    if (tag.tag === 'title') {
      tag.content = `${title} | ${siteTitle}`.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    }
    if (tag.attrs?.property === 'og:title') tag.attrs.content = title;
    if (tag.attrs?.name === 'description' || tag.attrs?.property === 'og:description')
      tag.attrs.content = description.includes('0.5.x') ? description : `${description.replace(/\.$/, '')} for IndexTables 0.5.x.`;
  }
});
