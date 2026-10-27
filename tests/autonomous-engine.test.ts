import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontmatter, stringifyFrontmatter } from '../autonomous-engine/obsidian';

test('frontmatter roundtrip', () => {
  const data = { title: 'T', uxScore: 8.5, tags: ['a', 'b'], status: 'ready' };
  const body = '# Hello\n\nContent here.';
  const str = stringifyFrontmatter(data, body);
  const parsed = parseFrontmatter(str);
  assert.equal(parsed.data.title, 'T');
  assert.equal(parsed.data.uxScore, 8.5);
  assert.deepEqual(parsed.data.tags, ['a', 'b']);
  assert.equal(parsed.data.status, 'ready');
  assert.match(parsed.body, /# Hello/);
});

test('frontmatter without block returns whole content', () => {
  const { data, body } = parseFrontmatter('just text');
  assert.deepEqual(data, {});
  assert.equal(body, 'just text');
});
