import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { readFileSync } from 'node:fs';
import YAML from 'yaml';
import { shareAlt, shareCard } from './src/lib/share.mjs';

const site = 'https://www.indextables.io';
// @spec SITE-UI-SHARE-001
const image = new URL(shareCard.path, site).href;

// @spec SITE-CONT-LAUNCH-001
const launched = YAML.parse(readFileSync(new URL('./data/launch.yaml', import.meta.url), 'utf8')).launched === true;
// @spec SITE-CONT-REDIR-001
const redirects = Object.fromEntries(
  Object.entries(YAML.parse(readFileSync(new URL('./data/redirects.yaml', import.meta.url), 'utf8'))).map(([from, to]) => [from + '/', to]),
);

const dir = (label, directory, collapsed = true) => ({ label, collapsed, items: [{ autogenerate: { directory } }] });

export default defineConfig({
  site,
  trailingSlash: 'always',
  redirects,
  vite: { resolve: { alias: { '@c': new URL('./src/components', import.meta.url).pathname } } },
  integrations: [
    starlight({
      title: 'IndexTables',
      routeMiddleware: './src/middleware/seo.ts',
      description: 'Search and retrieval on lakehouse tables, inside your query engine.',
      favicon: '/favicon.ico',
      // @spec SITE-UI-FONT-001
      customCss: ['@fontsource-variable/fraunces/opsz.css', '@fontsource-variable/inter/wght.css', '@fontsource-variable/jetbrains-mono/wght.css', './src/styles/theme.css'],
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/indextables/indextables' }],
      components: {
        SiteTitle: './src/components/SiteTitle.astro',
        PageTitle: './src/components/PageTitle.astro',
        Footer: './src/components/Footer.astro',
        PageFrame: './src/components/PageFrame.astro',
      },
      head: [
        ...Object.entries({
          'og:image': image,
          'og:image:width': String(shareCard.width),
          'og:image:height': String(shareCard.height),
          'og:image:alt': shareAlt,
        }).map(([property, content]) => ({ tag: 'meta', attrs: { property, content } })),
        { tag: 'meta', attrs: { name: 'twitter:image', content: image } },
        ...(launched ? [] : [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' } }]),
        { tag: 'link', attrs: { rel: 'alternate', type: 'text/plain', href: '/llms.txt', title: 'llms.txt' } },
        { tag: 'link', attrs: { rel: 'alternate', type: 'application/rss+xml', href: '/blog/rss.xml', title: 'IndexTables Blog (RSS)' } },
        { tag: 'link', attrs: { rel: 'alternate', type: 'application/atom+xml', href: '/blog/atom.xml', title: 'IndexTables Blog (Atom)' } },
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' } },
      ],
      sidebar: [
        dir('Why IndexTables', 'why'),
        dir('Learn', 'learn'),
        dir('Get started', 'start', false),
        {
          label: 'Guides',
          items: [
            dir('Worked examples', 'guides/examples'),
            dir('Tables', 'guides/tables'),
            dir('Query', 'guides/query'),
            dir('Companions', 'guides/companions'),
            dir('Catalogs', 'guides/catalogs'),
            dir('Storage and credentials', 'guides/storage'),
            dir('Maintenance', 'guides/maintenance'),
            dir('Operations', 'guides/operations'),
            dir('DataFusion', 'guides/datafusion'),
            dir('Polars', 'guides/polars'),
            dir('Migrate from 0.5.x', 'guides/migrate'),
          ],
        },
        dir('Concepts', 'concepts'),
        dir('Reference', 'reference'),
        dir('Blog', 'blog'),
      ],
    }),
  ],
});
