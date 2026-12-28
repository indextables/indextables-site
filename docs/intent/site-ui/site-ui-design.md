# Site UI

## Context and Design Philosophy

The look is "the highlighted page": a printed page with a marker pen. It is meant to be calm, readable and unlike both the 0.5.x site and the usual developer-tool dark gradient.

## Theme

| Token | Light | Use |
|---|---|---|
| Paper | `#FAF7F0` | Background |
| Ink | `#12161C` | Text, logo lines |
| Vermilion | `#C23A1E` | Links, primary action |
| Marker | `#FFD84D` | Behind matched terms and the key word of a headline; the logo's cell |
| Green / Amber / Slate | `#2F7D4F` / `#8A5800` / `#5B6573` | Available / Planned or changing / Deferred |

Headlines are set in Fraunces, body in Inter, code in JetBrains Mono. Borders are hairlines, corners are square, and there are no gradients, glows or shadows. A dark theme inverts paper and ink and keeps the marker.

## Logo

A 3×3 table grid with the centre cell filled in marker yellow: a hit found in a table. It stays legible at 16 px.

The drawings are kept as SVG in `src/assets/` (light logo, dark-theme logo, favicon), and `npm run logos` renders them to PNG, plus a `favicon.ico` and an Apple touch icon. The site serves only those renders: many corporate proxies block or flag any SVG file, because SVG can carry script. The check fails when an SVG source no longer matches the hash recorded at its last render.

## Search and link previews

Starlight renders metadata for each content page. Link previews use one 1200 × 630 PNG rendered from the site logo, Fraunces, Inter and the light theme. The home page is a website in Open Graph and uses one product title for search and sharing. Other pages are articles. Each page has one primary heading. On the splash page, the visible hero headline supplies it.

The home page exposes SoftwareApplication and WebSite structured data. Documentation exposes TechArticle and BreadcrumbList. Breadcrumbs use the visible Home link and page heading, so even a page without a landing page for its directory has a navigable trail. The blog index is a listing; only individual posts expose BlogPosting. Structured data repeats visible names, headings, bylines and dates.

The site check examines source descriptions, the share image and, with `--dist`, the built HTML. Rendered checks name the failing page and metadata.

## Site navigation

On wide screens (72rem and up) the header carries links to the seven sections on every page, so the home page, which has no sidebar, still leads into the documentation; documentation pages also show the full sidebar. Below that width the header links are hidden, because they would no longer fit beside the site name, search and theme controls. Documentation pages keep the sidebar down to 50rem and use the menu button below it. The home page has no sidebar, so it shows the menu button at every width below 72rem, and the menu opens the full sidebar. The home page also ends with cards for the sections.

## Page header

Below the title: an engine badge per engine the page applies to, a status badge when the status is not `available`, and the "View as Markdown" link. Legacy and still-changing pages show a notice.

## Tables

The first column of many tables holds a setting, a class or an error text. Such a name breaks across lines instead of pushing the other columns out of view; a table that still does not fit scrolls inside its own box.

## Spec chips and the "verified against" footer

`<Spec id="…"/>` renders an upstream ID or prefix as a small chip linking to the specs file at the pinned commit, with its status in the tooltip and a visible suffix when it is planned or deferred. Every page with citations ends with a "Verified against" block listing them and the commit the page was reviewed at.

## Home page

A splash page with the headline, a combined example in tabs per language and engine, "what the index answers", how it works with both table kinds, paths by reader, the talk, and availability.

## Talk embed

The presentation video is shown as a poster that loads the player from `youtube-nocookie.com` only on click, with chapter links and a plain link to YouTube. It is labelled as describing 0.5.x.

## Decisions & Alternatives

| Decision | Chosen | Rejected and why |
|---|---|---|
| Fonts | Served from this site, as variable fonts from the `@fontsource-variable` packages, with system fallbacks | A font service sends every reader's address to a third party and adds a connection before text renders |
| Logo format | SVG sources, served as PNG and ICO renders | Serving the SVG: corporate proxies flag SVG files as possibly malicious, so readers behind them see a warning or a missing logo |
| Video | Click to load | An eager embed loads third-party scripts and cookies on the home page |
