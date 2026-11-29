#!/usr/bin/env node
// Incremental guard for rendered band vocabulary. It scans added/changed lines
// in production TS/TSX under the three band surfaces; untouched portal copy is
// left for sequential Tracking B (#1054).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const webRequire = createRequire(new URL('../apps/web/package.json', import.meta.url));
const ts = webRequire('typescript');
const SURFACES = [
  'apps/web/src/features/bookings',
  'apps/web/src/features/portal',
  'apps/web/src/pages/portal',
];
const VISIBLE_ATTRIBUTES = new Set([
  'alt',
  'aria-description',
  'aria-label',
  'aria-roledescription',
  'aria-valuetext',
  'data-label',
  'data-tooltip',
  'label',
  'placeholder',
  'title',
]);
const VISIBLE_PROPERTIES = new Set([
  'ariaLabel',
  'buttonLabel',
  'description',
  'emptyLabel',
  'emptyMessage',
  'helperText',
  'label',
  'message',
  'placeholder',
  'sublabel',
  'text',
  'title',
  'triggerLabel',
]);
const BANNED = /\bband[\s-]+members?\b|\bchairs?\b|\bdeps?\b|\brosters?\b|\bsegments?\b|\bmembers?\b|\bcall[\s-]+times?\b|\bvacants?\b|\bwhole[\s-]+days?\b/gi;
const ALLOW_MARKER = 'band-vocabulary-allow:';
const ALLOW_FIX = 'add a reason after `band-vocabulary-allow:`';
const VOCABULARY_FIX =
  'use the approved player/part/package vocabulary, or add a reasoned inline allow comment for a genuine exception';

function normalizePath(filePath) {
  const absolute = resolve(ROOT, filePath);
  return relative(ROOT, absolute).split(sep).join('/');
}

export function isScannedFile(filePath) {
  const normalized = normalizePath(filePath);
  const productionSource = /\.(?:ts|tsx)$/.test(normalized) &&
    !/\.(?:stories|spec|test)\.tsx?$/.test(normalized);
  return productionSource && SURFACES.some((surface) => normalized.startsWith(`${surface}/`));
}

export function parseAddedLineNumbers(diffText) {
  const addedByFile = new Map();
  let currentFile = null;

  for (const line of diffText.split('\n')) {
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice('+++ b/'.length);
      continue;
    }
    const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
    if (!hunk || !currentFile || currentFile === '/dev/null') continue;

    const start = Number(hunk[1]);
    const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
    if (count === 0) continue;
    const lines = addedByFile.get(currentFile) ?? new Set();
    for (let offset = 0; offset < count; offset += 1) lines.add(start + offset);
    addedByFile.set(currentFile, lines);
  }

  return addedByFile;
}

function lineAt(sourceFile, position) {
  return sourceFile.getLineAndCharacterOfPosition(position).line + 1;
}

function enclosingScopes(node, sourceFile) {
  const scopes = [];
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isBlock(current) || ts.isModuleBlock(current) || ts.isSourceFile(current)) {
      scopes.push(current);
    }
  }
  return scopes;
}

function stringSegments(node, sourceFile) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return [{ text: node.text, position: node.getStart(sourceFile) + 1 }];
  }
  if (ts.isTemplateExpression(node)) {
    return [
      { text: node.head.text, position: node.head.getStart(sourceFile) + 1 },
      ...node.templateSpans.map((span) => ({
        text: span.literal.text,
        position: span.literal.getStart(sourceFile) + 1,
      })),
    ];
  }
  return [];
}

function collectConstantStrings(node, sourceFile, constants = new Map()) {
  if (
    ts.isVariableDeclaration(node) &&
    ts.isIdentifier(node.name) &&
    node.initializer &&
    ts.isVariableDeclarationList(node.parent) &&
    (node.parent.flags & ts.NodeFlags.Const) !== 0 &&
    stringSegments(node.initializer, sourceFile).length > 0
  ) {
    const declarations = constants.get(node.name.text) ?? [];
    declarations.push({ scope: enclosingScopes(node, sourceFile)[0] ?? sourceFile, initializer: node.initializer });
    constants.set(node.name.text, declarations);
  }
  ts.forEachChild(node, (child) => {
    collectConstantStrings(child, sourceFile, constants);
  });
  return constants;
}

function commentAllowances(sourceFile, addedLines) {
  const allowedLines = new Set();
  const invalidMarkers = [];
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.JSX,
    sourceFile.text,
  );

  let token = scanner.scan();
  while (token !== ts.SyntaxKind.EndOfFileToken) {
    if (token === ts.SyntaxKind.SingleLineCommentTrivia || token === ts.SyntaxKind.MultiLineCommentTrivia) {
      const comment = scanner.getTokenText();
      const markerAt = comment.toLowerCase().indexOf(ALLOW_MARKER);
      if (markerAt >= 0) {
        const position = scanner.getTokenPos();
        const line = lineAt(sourceFile, position);
        const reason = comment
          .slice(markerAt + ALLOW_MARKER.length)
          .replace(/\*\/\s*$/, '')
          .trim();
        if (!addedLines || addedLines.has(line)) {
          if (reason) allowedLines.add(line);
          else invalidMarkers.push({ line, position, term: 'band-vocabulary-allow', fix: ALLOW_FIX });
        }
      }
    }
    token = scanner.scan();
  }

  return { allowedLines, invalidMarkers };
}

function changedLineForMatch(addedLines, sourceLine, renderedLine) {
  if (!addedLines || addedLines.has(renderedLine)) return renderedLine;
  if (addedLines.has(sourceLine)) return sourceLine;
  return null;
}

function scanText(context, text, position, renderedPosition = null) {
  const { sourceFile, addedLines, allowedLines, violations } = context;
  BANNED.lastIndex = 0;
  let match;
  while ((match = BANNED.exec(text)) !== null) {
    const before = text.slice(0, match.index);
    const sourceLine = lineAt(sourceFile, position) + (before.match(/\n/g)?.length ?? 0);
    const renderedLine = renderedPosition === null ? sourceLine : lineAt(sourceFile, renderedPosition);
    const line = changedLineForMatch(addedLines, sourceLine, renderedLine);
    if (line === null || allowedLines.has(line)) continue;
    const positionForLine = line === renderedLine && renderedPosition !== null ? renderedPosition : position;
    violations.push({ line, position: positionForLine + match.index, term: match[0], fix: VOCABULARY_FIX });
  }
}

function scanRenderedExpression(node, context, renderedPosition = null) {
  if (!node) return;
  const { sourceFile, constantStrings } = context;
  if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
    visitRenderedNode(node, context);
    return;
  }
  if (ts.isIdentifier(node)) {
    const declarations = constantStrings.get(node.text) ?? [];
    for (const scope of enclosingScopes(node, sourceFile)) {
      const declaration = declarations.find((candidate) => candidate.scope === scope);
      if (declaration) {
        scanRenderedExpression(declaration.initializer, context, renderedPosition ?? node.getStart(sourceFile));
        break;
      }
    }
    return;
  }
  const segments = stringSegments(node, sourceFile);
  if (segments.length > 0) {
    for (const segment of segments) {
      scanText(context, segment.text, segment.position, renderedPosition);
    }
    return;
  }
  ts.forEachChild(node, (child) => scanRenderedExpression(child, context, renderedPosition));
}

function propertyName(node) {
  if (ts.isIdentifier(node) || ts.isStringLiteral(node)) return node.text;
  return '';
}

function visitJsxAttribute(node, context) {
  if (!VISIBLE_ATTRIBUTES.has(propertyName(node.name))) return;
  if (node.initializer && ts.isStringLiteral(node.initializer)) {
    scanText(context, node.initializer.text, node.initializer.getStart(context.sourceFile) + 1);
  } else if (node.initializer && ts.isJsxExpression(node.initializer)) {
    scanRenderedExpression(node.initializer.expression, context);
  }
}

function visitPropertyAssignment(node, context) {
  if (VISIBLE_PROPERTIES.has(propertyName(node.name))) {
    scanRenderedExpression(node.initializer, context);
    return true;
  }
  return false;
}

function visitRenderedNode(node, context) {
  const { sourceFile } = context;
  if (ts.isJsxText(node)) {
    scanText(context, node.getText(sourceFile), node.getStart(sourceFile));
    return;
  }
  if (ts.isJsxExpression(node)) {
    if (node.expression && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      scanRenderedExpression(node.expression, context);
    }
    return;
  }
  if (ts.isJsxAttribute(node)) {
    visitJsxAttribute(node, context);
    return;
  }
  if (ts.isPropertyAssignment(node) && visitPropertyAssignment(node, context)) return;
  ts.forEachChild(node, (child) => visitRenderedNode(child, context));
}

/** Return banned rendered strings in one production source file. `addedLines` scopes it to a diff. */
export function findViolations(source, filePath, addedLines = null) {
  const scriptKind = extname(filePath) === '.tsx' ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, scriptKind);
  const { allowedLines, invalidMarkers } = commentAllowances(sourceFile, addedLines);
  const context = {
    sourceFile,
    addedLines,
    allowedLines,
    violations: [...invalidMarkers],
    constantStrings: collectConstantStrings(sourceFile, sourceFile),
  };
  visitRenderedNode(sourceFile, context);
  return context.violations.sort((a, b) => a.position - b.position);
}

function changedFiles(base) {
  const result = spawnSync(
    'git',
    ['diff', '--no-ext-diff', '--no-renames', '--unified=0', base, 'HEAD', '--', ...SURFACES],
    { cwd: ROOT, encoding: 'utf8' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || `git diff exited ${result.status}`);
  return parseAddedLineNumbers(result.stdout);
}

function main() {
  const base = process.argv[2] || 'origin/main';
  const addedByFile = changedFiles(base);
  const violations = [];

  for (const [filePath, addedLines] of addedByFile) {
    if (!isScannedFile(filePath)) continue;
    const source = readFileSync(resolve(ROOT, filePath), 'utf8');
    for (const violation of findViolations(source, filePath, addedLines)) {
      violations.push({ filePath, ...violation });
    }
  }

  if (violations.length > 0) {
    console.error(`Band-vocabulary guard FAILED — ${violations.length} violation(s):`);
    for (const violation of violations) {
      console.error(`  ${violation.filePath}:${violation.line}  ${violation.term}  →  ${violation.fix}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log('Band-vocabulary guard: OK.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`Band-vocabulary guard could not run: ${error.message}`);
    process.exitCode = 1;
  }
}
