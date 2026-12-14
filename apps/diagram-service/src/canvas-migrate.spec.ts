/** V2.03C-U4 CLI rules (§2): read-only by default, explicit projects for development and for every writing mode. */
import { parseArgs } from './canvas-migrate';
import { summarize, type ProjectLine } from './canvas-migration';

const P = '0000aaaa-0000-4000-8000-000000000001';

describe('canvas-migrate options', () => {
  it('defaults to a dry-run on the isolated test database', () => {
    expect(parseArgs([])).toEqual({ mode: 'dry-run', target: 'test', all: false, ids: false });
  });
  it('needs named projects or --all for development and for freeze, apply and abort', () => {
    expect(() => parseArgs(['--target=development'])).toThrow('Name the projects');
    for (const mode of ['freeze', 'apply', 'abort']) expect(() => parseArgs([`--mode=${mode}`])).toThrow('Name the projects');
    expect(parseArgs(['--mode=apply', `--projects=${P}`, '--confirm=1'])).toEqual({ mode: 'apply', target: 'test', projects: [P], all: false, confirm: 1, ids: false });
    expect(parseArgs(['--mode=verify', '--target=development', '--all', '--ids'])).toMatchObject({ mode: 'verify', target: 'development', all: true, ids: true });
  });
  it('refuses unknown modes, targets, options, malformed or repeated project ids, and a non-numeric confirmation', () => {
    for (const bad of [['--mode=cutover'], ['--target=production'], ['--force'], [`--projects=${P.toUpperCase()}`], [`--projects=${P},${P}`], [`--projects=${P}`, '--all'], ['--confirm=all']]) expect(() => parseArgs(bad)).toThrow();
  });
});

describe('canvas-migrate summary', () => {
  it('totals per status and the per-project timing (median, p95)', () => {
    const line = (status: ProjectLine['status'], ms: number): ProjectLine => ({ project: P, mode: 'dry-run', status, ms });
    const s = summarize([line('MIGRATED', 10), line('MIGRATED', 30), line('EMPTY', 20), line('LESSON_NOT_EXACT', 40)]);
    expect(s).toMatchObject({ projects: 4, statuses: { EMPTY: 1, LESSON_NOT_EXACT: 1, MIGRATED: 2 }, msMedian: 20, msP95: 40 });
  });
});
