// Shortcut-detector helper: credits parameterised-test table rows with their body's assertions.
// Imported by ./shortcut-detector.mjs; exempt from detection along with it (bootstrap).

// Parameterised tests (`it.each([...])` / `test.each([...])`). Merging N look-alike tests into
// one table removes N-1 copies of the body's `expect(...)` lines while every case still runs
// them, so a raw line count reads the merge as deleted assertions (#1122). Each table row added
// in this diff is credited with the body's assertions: rows × body expects. Rows or bodies the
// diff doesn't show (a hunk gap) earn no credit — the tracker resets — so it can only under-credit.
const EACH_TABLE_OPEN = /\b(it|test)(\.(only|concurrent))?\.each\s*\(\s*\[/;
const EXPECT_CALL = /\bexpect\s*\(/;

/**
 * Walks the significant characters of one line from `start`, skipping string-literal contents and
 * `//` comments. `visit` returns true to stop. String state does not carry across lines.
 * @param {string} code
 * @param {number} start
 * @param {(ch: string, i: number) => boolean | void} visit
 * @returns {number} the index `visit` stopped at, or -1
 */
function scanCode(code, start, visit) {
  let quote = null;
  for (let i = start; i < code.length; i++) {
    const ch = code[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
    } else if (ch === '/' && code[i + 1] === '/') {
      return -1;
    } else if (visit(ch, i)) {
      return i;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      // The opening quote is visited (a string can start a table row); its contents are not.
      quote = ch;
    }
  }
  return -1;
}


const MAX_HEADER_LINES = 4;

/**
 * Tracks one `.each` table and its test callback across the added and context lines of a hunk.
 * Phases: `table` (counting rows) → `header` (until the callback's `=>`) → `arrow` (body or
 * expression?) → `body` (brace depth until the callback closes).
 */
export function createEachTracker() {
  let block = null;

  function finish() {
    const credit = block.addedRows * block.bodyExpects - block.addedBodyExpects;
    block = null;
    return Math.max(0, credit);
  }

  function countExpects(code, isAdded) {
    if (!EXPECT_CALL.test(code)) return;
    block.bodyExpects++;
    if (isAdded) block.addedBodyExpects++;
  }

  /** @returns {number} index just past the table's closing `]`, or -1 if still open */
  function scanTable(code, isAdded, start) {
    const end = scanCode(code, start, (ch) => {
      if (block.depth === 1 && block.expectingRow && !/[\s,\]]/.test(ch)) {
        if (isAdded) block.addedRows++;
        block.expectingRow = false;
      }
      if ('[{('.includes(ch)) block.depth++;
      else if (']})'.includes(ch)) block.depth--;
      else if (ch === ',' && block.depth === 1) block.expectingRow = true;
      return block.depth === 0;
    });
    return end === -1 ? -1 : end + 1;
  }

  /** @returns {boolean} true when the test callback has closed */
  function scanCallback(code, isAdded, start) {
    let closed = false;
    scanCode(code, start, (ch, i) => {
      if (block.phase === 'header') {
        if (ch === '=' && code[i + 1] === '>') block.phase = 'arrow';
        return false;
      }
      if (block.phase === 'arrow') {
        if (ch === '>' || /\s/.test(ch)) return false;
        if (ch !== '{') {
          // Expression-bodied callback (`=> expect(...)`): the rest of this line is the body.
          countExpects(code.slice(i), isAdded);
          closed = true;
          return true;
        }
        block.phase = 'body';
        block.depth = 0;
      }
      if (ch === '{') block.depth++;
      else if (ch === '}' && --block.depth === 0) closed = true;
      return closed;
    });
    return closed;
  }

  function feedAfterTable(code, isAdded, start) {
    if (start === -1) return 0;
    block.phase = 'header';
    block.headerLines = 0;
    return feedCallback(code, isAdded, start);
  }

  function feedCallback(code, isAdded, start) {
    if (block.phase === 'body') countExpects(code, isAdded);
    if (scanCallback(code, isAdded, start)) return finish();
    // A header that never reaches `=>` (e.g. a `function` callback) is not followed: no credit.
    if (block.phase === 'header' && ++block.headerLines >= MAX_HEADER_LINES) block = null;
    return 0;
  }

  return {
    reset() {
      block = null;
    },
    /** Feeds one added or context line; returns extra assertion credit when a block completes. */
    feed(code, isAdded) {
      if (!block) {
        const open = EACH_TABLE_OPEN.exec(code);
        if (!open) return 0;
        block = { phase: 'table', depth: 1, expectingRow: true, addedRows: 0, bodyExpects: 0, addedBodyExpects: 0 };
        return feedAfterTable(code, isAdded, scanTable(code, isAdded, open.index + open[0].length));
      }
      if (block.phase === 'table') return feedAfterTable(code, isAdded, scanTable(code, isAdded, 0));
      return feedCallback(code, isAdded, 0);
    },
  };
}
