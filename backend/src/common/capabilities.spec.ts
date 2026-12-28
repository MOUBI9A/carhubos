import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { AGENCY_CAPABILITIES, PLATFORM_CAPABILITIES, ROLE_PRESETS, STAFF_PRESETS } from './capabilities';

function controllers(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? controllers(join(dir, e.name)) : e.name.endsWith('.controller.ts') ? [join(dir, e.name)] : [],
  );
}

describe('capability catalog', () => {
  const known = new Set<string>([...AGENCY_CAPABILITIES, ...PLATFORM_CAPABILITIES]);

  it('every capability a controller asks for exists (a typo would lock everybody out)', () => {
    const unknown = controllers(join(__dirname, '..')).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/RequireCapabilities\(([^)]*)\)/g)]
        .flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((c) => c[1]))
        .filter((c) => !known.has(c))
        .map((c) => `${file}: ${c}`),
    );
    expect(unknown).toEqual([]);
  });

  it('presets only hold capabilities from the catalog', () => {
    for (const caps of [...Object.values(ROLE_PRESETS), ...Object.values(STAFF_PRESETS)]) {
      expect(caps.filter((c) => !known.has(c))).toEqual([]);
    }
  });
});
