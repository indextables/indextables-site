import { defineRouteMiddleware } from '@astrojs/starlight/route-data';

export const onRequest = defineRouteMiddleware(({ locals, site, url }) => {
  const { head, entry, siteTitle } = locals.starlightRoute;
  const path = url.pathname;
  if (path.startsWith('/0.5/')) labelArchive(head, entry.data, siteTitle);

  // @spec SITE-UI-JSONLD-001
  if (entry.id === '404') {
    // @spec SITE-CONT-SEO-DESC-001
    for (const tag of head) {
      if (tag.attrs?.name === 'description' || tag.attrs?.property === 'og:description')
        tag.attrs.content = 'This IndexTables page could not be found. Use the site navigation or search to find the documentation you need.';
    }
    return;
  }
  if (!site || path === '/blog/') return;
  const data = entry.data;
  const canonical = new URL(path, site).href;
  const home = new URL('/', site).href;
  let graph;
  if (path === '/') {
    graph = [
      {
        '@type': 'SoftwareApplication',
        name: siteTitle,
        description: 'Full-text search and retrieval on lakehouse tables, inside your query engine.',
        url: home,
      },
      { '@type': 'WebSite', name: siteTitle, url: home },
    ];
  } else if (path.startsWith('/blog/')) {
    if (!data.date) return;
    graph = [{
      '@type': 'BlogPosting',
      headline: data.title,
      url: canonical,
      datePublished: data.date.toISOString().slice(0, 10),
      ...(data.authors.length && { author: data.authors.map((name) => ({ '@type': 'Person', name })) }),
    }];
  } else {
    graph = [
      { '@type': 'TechArticle', headline: data.title, url: canonical },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: siteTitle, item: home },
          { '@type': 'ListItem', position: 2, name: data.title, item: canonical },
        ],
      },
    ];
  }

  head.push({
    tag: 'script',
    attrs: { type: 'application/ld+json' },
    content: JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll('<', '\\u003c'),
  });
});

// @spec SITE-CONT-SEO-ARCH-001
function labelArchive(
  head: App.Locals['starlightRoute']['head'],
  data: { title: string; description?: string },
  siteTitle: string,
) {
  const title = data.title.includes('0.5.x') ? data.title : `${data.title} (0.5.x)`;
  const description = data.description ?? '';
  for (const tag of head) {
    if (tag.tag === 'title') {
      tag.content = `${title} | ${siteTitle}`.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    }
    if (tag.attrs?.property === 'og:title') tag.attrs.content = title;
    if (tag.attrs?.name === 'description' || tag.attrs?.property === 'og:description')
      tag.attrs.content = description.includes('0.5.x') ? description : `${description.replace(/\.$/, '')} for IndexTables 0.5.x.`;
  }
}
