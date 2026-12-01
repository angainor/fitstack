import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS_PATH = path.join(ROOT, 'doc/readme.css');

const SWITCH_MARKUP = `<div class="figure-switch" role="group" aria-label="Screenshot theme">
  <span>Theme</span>
  <button type="button" data-figure-theme="dark" aria-pressed="true">Dark</button>
  <button type="button" data-figure-theme="light" aria-pressed="false">Light</button>
</div>`;

const SWITCH_SCRIPT = `(() => {
  const STORAGE_KEY = 'fitstack-readme-theme';
  const buttons = [...document.querySelectorAll('[data-figure-theme]')];
  const shots = [...document.querySelectorAll('img[data-dark][data-light]')];
  let stored = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    stored = null;
  }
  const systemDark = window.matchMedia
    && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const initial = stored === 'dark' || stored === 'light'
    ? stored
    : (systemDark ? 'dark' : 'light');

  function apply(theme) {
    for (const img of shots) {
      const src = img.dataset[theme];
      if (src && img.getAttribute('src') !== src) {
        img.setAttribute('src', src);
      }
    }
    for (const button of buttons) {
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.figureTheme === theme),
      );
    }
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      const theme = button.dataset.figureTheme;
      try {
        localStorage.setItem(STORAGE_KEY, theme);
      } catch {
        // The switch still works when storage is unavailable.
      }
      apply(theme);
    });
  }

  apply(initial);
})();`;

function convertScreenshots(html) {
  const start = html.indexOf('<h2 id="screenshots">');
  if (start === -1) return html;

  const nextHeading = html.indexOf('<h2 ', start + 1);
  const end = nextHeading === -1 ? html.length : nextHeading;
  let section = html.slice(start, end);

  section = section.replace(
    /<p>\s*<picture>([\s\S]*?)<\/picture>\s*<\/p>\s*<p>(<strong>[\s\S]*?)<\/p>/g,
    (match, inner, caption) => {
      const dark = inner.match(/<source\b[^>]*\bsrcset="([^"]+)"/)?.[1];
      const img = inner.match(/<img\b[^>]*>/)?.[0] ?? '';
      const light = img.match(/\bsrc="([^"]+)"/)?.[1];
      const alt = img.match(/\balt="([^"]*)"/)?.[1] ?? '';
      if (!dark || !light) return match;
      return `<figure class="readme-figure">\n<img data-dark="${dark}" data-light="${light}" src="${light}" alt="${alt}">\n<figcaption>${caption}</figcaption>\n</figure>`;
    },
  );

  section = section.replace(
    /<p>\s*<img\b([^>]*)>\s*<\/p>\s*<p>(<strong>[\s\S]*?)<\/p>/g,
    (match, attrs, caption) => {
      const src = attrs.match(/\bsrc="([^"]+)"/)?.[1];
      const alt = attrs.match(/\balt="([^"]*)"/)?.[1] ?? '';
      if (!src) return match;
      return `<figure class="readme-figure">\n<img src="${src}" alt="${alt}">\n<figcaption>${caption}</figcaption>\n</figure>`;
    },
  );

  if (!section.includes('class="figure-switch"')) {
    section = section.replace(
      /<figure class="readme-figure">/,
      `${SWITCH_MARKUP}\n<figure class="readme-figure">`,
    );
  }

  return html.slice(0, start) + section + html.slice(end);
}

export function styleReadme(html, css) {
  if (html.includes('data-fitstack-readme="styled"')) return html;

  let out = html
    .replace(/<header id="title-block-header">[\s\S]*?<\/header>\s*/, '')
    .replace(/\s*<link rel="stylesheet" href="doc\/readme\.css"\s*\/?>\s*/g, '\n')
    .replace(/<style data-fitstack-readme>[\s\S]*?<\/style>\s*/g, '')
    .replace(/<script data-fitstack-readme>[\s\S]*?<\/script>\s*/g, '')
    .replace(/<div class="figure-switch"[\s\S]*?<\/div>\s*/g, '');

  const styleTag = `<style data-fitstack-readme>\n${css.trim()}\n</style>`;
  if (out.includes('</head>')) {
    out = out.replace('</head>', `${styleTag}\n</head>`);
  } else {
    out = `<!DOCTYPE html>\n<html lang="en" data-fitstack-readme="styled">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>GPXstack</title>\n${styleTag}\n</head>\n<body>\n${out}\n</body>\n</html>\n`;
  }

  out = out.replace(/<html\b([^>]*)>/, (match, attrs) => {
    let next = attrs
      .replace(/\blang=""/, 'lang="en"')
      .replace(/\bxml:lang=""/, 'xml:lang="en"');
    if (!next.includes('data-fitstack-readme=')) {
      next += ' data-fitstack-readme="styled"';
    }
    return `<html${next}>`;
  });

  out = convertScreenshots(out);

  if (!out.includes('data-fitstack-readme-script')) {
    const scriptTag = `<script data-fitstack-readme-script>\n${SWITCH_SCRIPT}\n</script>`;
    out = out.includes('</body>')
      ? out.replace('</body>', `${scriptTag}\n</body>`)
      : `${out}\n${scriptTag}\n`;
  }

  return out;
}

if (
  process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const htmlPath = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.join(ROOT, 'README.html');
  const css = fs.readFileSync(CSS_PATH, 'utf8');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const styled = styleReadme(html, css);

  if (styled === html) {
    console.log(`${path.relative(ROOT, htmlPath)} is already styled`);
  } else {
    fs.writeFileSync(htmlPath, styled);
    console.log(`Styled ${path.relative(ROOT, htmlPath)}`);
  }
}
