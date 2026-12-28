// @spec SITE-UI-SHARE-001
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openSync } from 'fontkit';
import sharp from 'sharp';
import { shareCard } from '../src/lib/share.mjs';

const { width, height, name, tagline } = shareCard;
const logo = readFileSync(new URL('../src/assets/logo.svg', import.meta.url), 'utf8');
const theme = readFileSync(new URL('../src/styles/theme.css', import.meta.url), 'utf8');
const light = theme.match(/:root\[data-theme='light'\]\s*\{([^}]+)\}/)[1];
const color = (token) => light.match(new RegExp(`--${token}: (#[0-9A-Fa-f]+)`))[1];

function fontPaths(text, fontName, size, x, baseline) {
  const fontPath = import.meta.resolve(`@fontsource-variable/${fontName}/files/${fontName}-latin-wght-normal.woff2`);
  const font = openSync(fileURLToPath(fontPath));
  const { glyphs, positions } = font.layout(text);
  let offset = 0;
  const paths = glyphs.map((glyph, i) => {
    const { xOffset, yOffset, xAdvance } = positions[i];
    const path = `<path transform="translate(${offset + xOffset} ${yOffset})" d="${glyph.path.toSVG()}"/>`;
    offset += xAdvance;
    return path;
  });
  const scale = size / font.unitsPerEm;
  return `<g fill="${color('ink')}" transform="translate(${x} ${baseline}) scale(${scale} ${-scale})">${paths.join('')}</g>`;
}

const card = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <rect width="${width}" height="${height}" fill="${color('paper')}"/>
  <rect width="${width}" height="14" fill="${color('marker')}"/>
  <rect x="80" y="70" width="1040" height="490" fill="none" stroke="${color('rule')}" stroke-width="2"/>
  <g transform="translate(124 133) scale(2.6)">${logo}</g>
  ${fontPaths(name, 'fraunces', 111, 124, 355)}
  <rect x="124" y="387" width="64" height="5" fill="${color('accent')}"/>
  ${fontPaths(tagline, 'inter', 39, 124, 458)}
</svg>`;

await sharp(Buffer.from(card)).png().toFile(new URL(`../public${shareCard.path}`, import.meta.url).pathname);
