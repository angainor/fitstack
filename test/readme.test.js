import test from 'node:test';
import assert from 'node:assert/strict';

import { styleReadme } from '../tools/style_readme.mjs';

const html = `<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="" xml:lang="">
<head>
<meta charset="utf-8" />
<title>GPXstack</title>
<link rel="stylesheet" href="doc/readme.css" />
</head>
<body>
<header id="title-block-header">
<h1 class="title">GPXstack</h1>
</header>
<h1 id="gpxstack-sports-activity-comparison">GPXstack — sports activity comparison</h1>
<h2 id="screenshots">Screenshots</h2>
<p>Intro.</p>
<p><picture>
<source media="(prefers-color-scheme: dark)" srcset="doc/main_dark.png">
<img src="doc/main_light.png" alt="Main window">
</picture></p>
<p><strong>Main window.</strong> Caption one.</p>
<p><img src="doc/focus_overview.png" alt="Overview"></p>
<p><strong>Overview.</strong> Caption two.</p>
<h2 id="how-to-run">How to run</h2>
</body>
</html>`;

test('styleReadme builds the figure gallery and inline switch', () => {
  const out = styleReadme(html, ':root { color-scheme: light dark; }');

  assert.match(out, /<html[^>]*data-fitstack-readme="styled"/);
  assert.match(out, /<style data-fitstack-readme>/);
  assert.doesNotMatch(out, /title-block-header/);
  assert.doesNotMatch(out, /<link rel="stylesheet"/);

  assert.match(out, /data-dark="doc\/main_dark.png"/);
  assert.match(out, /data-light="doc\/main_light.png"/);
  assert.match(
    out,
    /<figcaption><strong>Main window\.<\/strong> Caption one\.<\/figcaption>/,
  );
  assert.match(out, /<img src="doc\/focus_overview.png" alt="Overview">/);
  assert.match(
    out,
    /<figcaption><strong>Overview\.<\/strong> Caption two\.<\/figcaption>/,
  );

  assert.match(out, /class="figure-switch"/);
  assert.match(out, /data-fitstack-readme-script/);
  assert.match(out, /fitstack-readme-theme/);
});

test('styleReadme is idempotent', () => {
  const once = styleReadme(html, 'body { max-width: 1080px; }');
  assert.equal(styleReadme(once, 'body { max-width: 1080px; }'), once);
});
