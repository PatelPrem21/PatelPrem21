import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, getTheme, contrast, mixHex } from '../src/themes.js';

test('at least three themes, and unknown names are rejected', () => {
  assert.ok(Object.keys(THEMES).length >= 3);
  assert.throws(() => getTheme('__proto__'), /Unknown theme/);
  assert.throws(() => getTheme('<x>'), /Unknown theme/);
});

test('text on its chip meets WCAG AA (4.5:1) in every theme', () => {
  for (const [name, t] of Object.entries(THEMES)) {
    assert.ok(contrast(t.text, t.chip) >= 4.5, `${name} text`);
    assert.ok(contrast(t.subtext, t.chip) >= 4.5, `${name} subtext`);
  }
});

test('tidewater outline stays visible on GitHub light (#ffffff) and dark (#0d1117)', () => {
  const t = THEMES.tidewater;
  assert.ok(t.transparent);
  // Chips carry the text, so both page backgrounds are fine; the outline must show on white,
  // and the mid-tone rock must show on near-black.
  assert.ok(contrast(t.outline, '#ffffff') >= 3);
  assert.ok(contrast(t.rock[0], '#0d1117') >= 3);
});

test('mixHex blends endpoints exactly', () => {
  assert.equal(mixHex('#000000', '#ffffff', 0), '#000000');
  assert.equal(mixHex('#000000', '#ffffff', 1), '#ffffff');
  assert.equal(mixHex('#000000', '#ffffff', 0.5), '#808080');
});
