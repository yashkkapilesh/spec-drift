import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSpec, identifiers, routeKey, stripInline } from '../src/spec.js';
import { read } from './helpers.js';

test('extracts ID-led requirements, skips problem, non-goals and open questions', () => {
  const { title, requirements } = parseSpec(read('examples/team-invites/docs/specs/team-invites.md'));
  assert.equal(title, 'Team invites');
  assert.deepEqual(requirements.map((r) => r.id), ['INV-1', 'INV-2', 'INV-3', 'INV-4', 'INV-5', 'INV-6', 'INV-7', 'INV-8', 'INV-9', 'INV-10', 'INV-11', 'INV-12', 'INV-13', 'INV-14', 'INV-15', 'AC-1']);
  assert.equal(requirements.find((r) => r.id === 'INV-3')?.line, 16);
  assert.ok(!requirements.some((r) => /SSO|reminder|tickets/.test(r.text)));
});

test('classifies EARS, modal and Gherkin scenarios', () => {
  const { requirements } = parseSpec(read('examples/team-invites/docs/specs/team-invites.md'));
  assert.equal(requirements.find((r) => r.id === 'INV-5')?.kind, 'ears');
  assert.equal(requirements.find((r) => r.id === 'INV-2')?.kind, 'modal');
  const ac = requirements.find((r) => r.id === 'AC-1');
  assert.equal(ac?.kind, 'scenario');
  assert.match(ac?.text ?? '', /Expired invite link: Given/);
  assert.equal(ac?.quantities.length, 0, 'numbers in Given steps are setup, not expectations');
});

test('numbers requirements without IDs and finds sentences with shall/must in paragraphs', () => {
  const { requirements } = parseSpec('# Search\n\n## Requirements\n\n- Results must load within 2 seconds.\n- Users can save a search.\n\nThe system shall keep 10 saved searches. Some context here.\n');
  assert.deepEqual(requirements.map((r) => [r.id, r.text]), [
    ['R-01', 'Results must load within 2 seconds.'],
    ['R-02', 'Users can save a search.'],
    ['R-03', 'The system shall keep 10 saved searches.'],
  ]);
});

test('reads requirement tables and suffixes duplicate IDs', () => {
  const md = '## Requirements\n\n| ID | Requirement | Priority |\n| --- | --- | --- |\n| FR-1 | Export must include headers | P1 |\n| FR-1 | Export must be UTF-8 | P2 |\n';
  const { requirements } = parseSpec(md);
  assert.deepEqual(requirements.map((r) => [r.id, r.kind]), [['FR-1', 'table'], ['FR-1.2', 'table']]);
});

test('ignores code fences (except Gherkin) and HTML comments', () => {
  const md = '## Requirements\n\n```js\nconst MUST = "users must not see this";\n```\n<!-- The system shall be hidden. -->\n- The export must be fast enough for 1000 rows.\n';
  const { requirements } = parseSpec(md);
  assert.equal(requirements.length, 1);
  assert.match(requirements[0].text, /1000 rows/);
});

test('reads a Gherkin feature file', () => {
  const { title, requirements } = parseSpec(read('examples/checkout-coupons/specs/coupons.feature'));
  assert.equal(title, 'Coupon codes at checkout');
  assert.equal(requirements.length, 5);
  assert.deepEqual(requirements[4].quantities.map((q) => [q.value, q.unit, q.op]), [[50, '%', 'max']]);
});

test('identifiers: code spans, routes, constants, quoted UI copy', () => {
  const ids = identifiers('Revoke with `DELETE /api/invites/:id`, set MAX_SEATS and show "Invite expired" via sendInvite');
  assert.ok(ids.includes('/api/invites/:id'));
  assert.ok(ids.includes('MAX_SEATS'));
  assert.ok(ids.includes('sendInvite'));
  assert.ok(ids.includes('"Invite expired"'));
  assert.equal(routeKey('/api/invites/{inviteId}/'), routeKey('/api/invites/:id'));
  assert.equal(stripInline('**Bold** [link](x.md) `code`'), 'Bold link code');
});
