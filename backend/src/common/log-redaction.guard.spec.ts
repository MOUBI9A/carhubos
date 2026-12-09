import { readFileSync, readdirSync, statSync } from 'fs';
import { join, resolve } from 'path';

/**
 * P1-06 Slice 0 — repo-level log-redaction guard (design §6 acceptance).
 *
 * Fails the build if a non-spec source file logs a raw sensitive identifier
 * (email, phone, plate, name, message body, provider error body, token,
 * secret, …) without routing *that interpolation* through a redaction helper.
 *
 * Two deliberate design points (added after Vercel agent review):
 *  1. Per-interpolation, not per-call: a redaction helper in a logger call does
 *     NOT suppress other raw interpolations in the same call.
 *  2. Case-insensitive sensitive-name matching: the interpolated leaf is
 *     lowercased and the set is lowercase, so camelCased fields
 *     (`licensePlate`, `firstName`, `apiKey`, …) are NOT exempted.
 *
 * Test files and the redaction helper itself are excluded.
 */

const SRC_ROOT = resolve(__dirname, '..'); // backend/src

const LOGGER_CALLS =
  /\b(?:this\.logger|logger|requestLogger|console)\.(?:log|warn|error|verbose|debug|info)\s*\(/g;

const INTERP = /\$\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g;

// A redaction helper call at the very start of the interpolation, e.g.
// ${redactEmail(x)} or ${maskPhone(t).slice(0, 20)}. Method chaining after a
// helper is fine; a bare sensitive identifier is not.
const REDACTED_INTERP = /^(?:redactEmail|redactPhone|maskPhone|redactPlate|redactText|redactUrl|redactStoragePath|scrubAuditState|redactSensitiveKeys|redactCustomerId)\s*\(/i;

const SENSITIVE_LEAVES = new Set(
  (
    'email phone mobile licensePlate plate firstName lastName fullName ' +
    'customerName password passwd pwd token secret apiKey api_key errorBody ' +
    'errorbody accountNumber iban ssn'
  )
    .split(/\s+/)
    .filter(Boolean)
    .map((s) => s.toLowerCase()),
);

const DERIVED = new Set(['length', 'tonumber', 'tostring', 'valueof']);

/**
 * Lowercase leaf of a member path, ignoring trailing derived or arbitrary
 * method calls. `user.email` -> 'email'; `user.email.trim()` -> 'email'
 * (still raw PII); `message.length` / `x.toNumber()` -> null (derived, not a
 * raw PII value).
 */
function sensitiveLeaf(expr: string): string | null {
  let e = expr.trim();
  for (let guard = 0; guard < 20; guard++) {
    if (!e.endsWith(')')) break;
    // Find the '(' that matches the final ')'.
    let d = 0;
    let openIdx = -1;
    for (let i = e.length - 1; i >= 0; i--) {
      if (e[i] === ')') d++;
      else if (e[i] === '(' && --d === 0) { openIdx = i; break; }
    }
    if (openIdx === -1) break;
    let ns = openIdx;
    while (ns > 0 && /[A-Za-z0-9_$]/.test(e[ns - 1])) ns--;
    const name = e.slice(ns, openIdx).toLowerCase();
    const base = e.slice(0, ns).replace(/\.\s*$/, '');
    if (DERIVED.has(name)) {
      if (base === '') return null; // pure derived value, not a raw PII value
      e = base;
      continue;
    }
    e = base; // non-derived method call: strip, keep base for re-check
  }
  const leaf = e.split('.').pop()!.trim();
  return SENSITIVE_LEAVES.has(leaf.toLowerCase()) ? leaf.toLowerCase() : null;
}

/** Find sensitive interpolations in a single logger-call argument string. */
function findUnredactedInterpolations(args: string): string[] {
  const out: string[] = [];
  INTERP.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INTERP.exec(args)) !== null) {
    const expr = m[1].trim();
    if (REDACTED_INTERP.test(expr)) continue; // this interpolation is redacted
    const leaf = sensitiveLeaf(expr);
    if (leaf) out.push(`\${${expr}} (leaf: ${leaf})`);
  }
  return out;
}

/** Extract the text of a call's balanced parentheses starting at `open` (index of '('). */
function extractCallArgs(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') {
      depth--;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return text.slice(open + 1); // unbalanced; return to end
}

export function scanFile(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const findings: string[] = [];
  LOGGER_CALLS.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = LOGGER_CALLS.exec(text)) !== null) {
    const open = text.indexOf('(', m.index);
    if (open === -1) continue;
    const args = extractCallArgs(text, open);
    if (!args) continue;
    const bad = findUnredactedInterpolations(args);
    if (bad.length) {
      const line = text.slice(0, m.index).split('\n').length;
      findings.push(
        `${file.replace(SRC_ROOT, 'src')}:${line} logs unredacted ${bad.join('; ')}`,
      );
    }
  }
  return findings;
}

function listSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist') continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      listSourceFiles(full, out);
    } else if (full.endsWith('.ts') || full.endsWith('.tsx')) {
      if (!full.endsWith('.spec.ts') && !full.endsWith('.spec.tsx')) out.push(full);
    }
  }
  return out;
}

describe('P1-06 Slice 0 — log-redaction guard (repo-wide)', () => {
  const files = listSourceFiles(SRC_ROOT);
  it('scans a meaningful number of source files', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it('never logs raw sensitive identifiers without a per-interpolation redaction helper', () => {
    const findings: string[] = [];
    for (const f of files) findings.push(...scanFile(f));
    expect(findings).toEqual([]);
  });
});

describe('log-redaction guard — logic (per-interpolation, case-insensitive)', () => {
  // Reuse the exported scanner against synthetic snippets by writing them to a
  // temp file is overkill; test the pure pieces through scanFile via a helper
  // that mirrors it. Instead, assert on the exported primitives indirectly by
  // scanning a constructed tree is not possible here, so we test the rules
  // directly with small local reimplementations of the two key predicates.
  const isRedactedInterp = (expr: string) => REDACTED_INTERP.test(expr.trim());
  const leafOf = (expr: string) => sensitiveLeaf(expr);

  it('flags a raw email even when a sibling interpolation is redacted', () => {
    const bad = findUnredactedInterpolations(
      '`to ${redactEmail(a)} and raw ${user.email}`',
    );
    expect(bad.length).toBe(1);
    expect(bad[0]).toContain('user.email');
  });

  it('allows an interpolation that is itself redacted', () => {
    expect(
      findUnredactedInterpolations('`to ${redactEmail(a)} plate ${maskPhone(p)}`'),
    ).toEqual([]);
  });

  it('detects camelCased sensitive fields (case-insensitive)', () => {
    expect(leafOf('user.licensePlate')).toBe('licenseplate');
    expect(leafOf('obj.firstName')).toBe('firstname');
    expect(leafOf('cfg.apiKey')).toBe('apikey');
    expect(leafOf('user.email')).toBe('email');
  });

  it('does not flag derived values (.length / .toNumber)', () => {
    expect(leafOf('message.length')).toBeNull();
    expect(leafOf('redactText(x).length')).toBeNull();
  });

  it('treats a non-helper method on a sensitive object as a finding', () => {
    // e.g. ${user.email.trim()} — still a raw PII leak, not a helper call.
    expect(leafOf('user.email.trim()')).not.toBeNull();
    expect(isRedactedInterp('redactEmail(user.email)')).toBe(true);
    expect(isRedactedInterp('user.email')).toBe(false);
  });
});