import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  findViolations,
  isScannedFile,
  parseAddedLineNumbers,
} from './check-band-vocabulary.mjs';

test('flags banned vocabulary in JSX text', () => {
  const violations = findViolations(
    'const View = () => <p>Fill this chair.</p>;',
    'apps/web/src/features/bookings/PartRow.tsx',
    new Set([1]),
  );

  assert.deepEqual(violations.map(({ term }) => term), ['chair']);
});

test('flags rendered string literals and visible JSX attributes', () => {
  const violations = findViolations(
    `const View = () => <button aria-label="Whole day">{'Call time'}</button>;`,
    'apps/web/src/features/bookings/PartRow.tsx',
    new Set([1]),
  );

  assert.deepEqual(violations.map(({ term }) => term), ['Whole day', 'Call time']);
});

test('visits JSX nested in a rendered expression once', () => {
  const violations = findViolations(
    'const View = () => <>{ready && <span>Chair</span>}</>;',
    'apps/web/src/features/bookings/PartRow.tsx',
    new Set([1]),
  );

  assert.deepEqual(violations.map(({ term }) => term), ['Chair']);
});

test('flags string labels used by rendered action menus', () => {
  const violations = findViolations(
    `const actions = [{ label: 'Remove band member' }];`,
    'apps/web/src/features/bookings/PartRow.tsx',
    new Set([1]),
  );

  assert.deepEqual(violations.map(({ term }) => term), ['band member']);
});

test('identifiers, non-rendered literals, and comments are ignored', () => {
  const source = [
    `const chair = 'chair'; // dep, roster, segment`,
    `const memberId = 'member-1';`,
    `const View = () => <span>{chair}{memberId}</span>;`,
  ].join('\n');

  assert.deepEqual(
    findViolations(source, 'apps/web/src/features/bookings/PartRow.tsx', new Set([1, 2, 3])),
    [],
  );
});

test('a reasoned inline allow comment exempts a changed line', () => {
  const source = 'const View = () => <p>Vacant</p>; // band-vocabulary-allow: legacy copy pending #1054';

  assert.deepEqual(
    findViolations(source, 'apps/web/src/features/portal/BandGigSheet.tsx', new Set([1])),
    [],
  );
});

test('an allow marker without a reason is reported and does not exempt the banned word', () => {
  const source = 'const View = () => <p>Vacant</p>; // band-vocabulary-allow:';
  const violations = findViolations(
    source,
    'apps/web/src/features/portal/BandGigSheet.tsx',
    new Set([1]),
  );

  assert.deepEqual(violations.map(({ term }) => term), ['Vacant', 'band-vocabulary-allow']);
});

test('the changed-line filter ignores untouched legacy copy', () => {
  const source = [
    'const Legacy = () => <p>Vacant</p>;',
    'const Added = () => <p>Whole day</p>;',
  ].join('\n');

  assert.deepEqual(
    findViolations(source, 'apps/web/src/features/portal/BandGigSheet.tsx', new Set([2]))
      .map(({ term, line }) => ({ term, line })),
    [{ term: 'Whole day', line: 2 }],
  );
});

test('parses added line numbers from a zero-context git diff', () => {
  const diff = [
    'diff --git a/apps/web/src/features/bookings/PartRow.tsx b/apps/web/src/features/bookings/PartRow.tsx',
    '--- a/apps/web/src/features/bookings/PartRow.tsx',
    '+++ b/apps/web/src/features/bookings/PartRow.tsx',
    '@@ -2,0 +3,2 @@',
    '+const label = "Dep";',
    '+const text = "chair";',
  ].join('\n');
  const added = parseAddedLineNumbers(diff);

  assert.deepEqual([...added.get('apps/web/src/features/bookings/PartRow.tsx')], [3, 4]);
});

test('scans only production TypeScript in the declared band surfaces', () => {
  assert.equal(isScannedFile('apps/web/src/features/bookings/PartRow.tsx'), true);
  assert.equal(isScannedFile('apps/web/src/features/portal/BandGigSheet.tsx'), true);
  assert.equal(isScannedFile('apps/web/src/pages/portal/BandPortalPage.tsx'), true);
  assert.equal(isScannedFile('apps/web/src/features/bookings/PartRow.stories.tsx'), false);
  assert.equal(isScannedFile('apps/web/src/features/bookings/PartRow.spec.tsx'), false);
  assert.equal(isScannedFile('apps/api/src/bookings/bookings.service.ts'), false);
  assert.equal(isScannedFile('apps/web/src/lib/constants.ts'), false);
});
