import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render } from '@testing-library/react';
import { useState, useSyncExternalStore } from 'react';
import { CHARACTER_CAST, CHARACTER_PARTS, CanvasSession, EMPTY_DOCUMENT, type AnyCanvasDocument, type Character } from '@nx-learning/canvas-core';
import Characters, { colourOf } from '../src/app/ui-v2/characters';
import { characterCode, characterPage } from '../src/app/ui-v2/character-export';
import { choose, uicSelect } from './uic-select';

// Characters, stage 1: the real session and the real engine file (jsdom draws nothing, but the SVG and its settings are there).
const SOURCE = readFileSync(join(__dirname, '../public/characters/archloom-character.js'), 'utf8');
type Engine = CustomElementConstructor & { parts: Record<string, string[]> };
const engine = () => customElements.get('archloom-character') as Engine;
beforeAll(() => {
  Object.assign(window, { matchMedia: () => ({ matches: false }), CSS: { supports: (_: string, v: string) => /^#[0-9a-f]{6}$/i.test(v) } });
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  global.fetch = jest.fn(async () => ({ ok: true, text: async () => SOURCE })) as never;
  new Function(SOURCE)();
});

const made = (id: string, i: number): Character => { const { name, bg, look } = CHARACTER_CAST[i]; return { id, name, bg, look }; };
let session: CanvasSession;
let tutor: jest.Mock | undefined;
beforeEach(() => { tutor = undefined; });
function Host({ writable }: { writable: boolean }) {
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return <><header ref={setSlot} /><Characters session={session} writable={writable} exportSlot={slot} tutor={tutor as never} /></>;
}
async function open(characters: Character[] = [], writable = true) {
  session = new CanvasSession({ endpoint: '', fetch: (async () => { throw new Error('no network'); }) as never });
  session.recover({ ...EMPTY_DOCUMENT, format: 2, ...(characters.length && { characters }) } as AnyCanvasDocument);
  let view!: ReturnType<typeof render>;
  await act(async () => { view = render(<Host writable={writable} />); });
  return view;
}
const her = (view: ReturnType<typeof render>) => view.container.querySelector('.v2-ch-well archloom-character') as HTMLElement & { look: Record<string, string> };

it('the engine and the saved document know the same parts, in the same order', () => {
  expect(engine().parts).toEqual(Object.fromEntries(Object.entries(CHARACTER_PARTS).map(([k, o]) => [k, Object.keys(o)])));
});

it('every hair, clothes, hat and pose draws with every other one', () => {
  const el = document.createElement('archloom-character') as HTMLElement & { look: object };
  const groups = [...el.shadowRoot!.querySelectorAll('[data-v]')], P = CHARACTER_PARTS;
  let n = 0;
  for (const hair of Object.keys(P.hair)) for (const clothes of Object.keys(P.clothes)) for (const hat of Object.keys(P.hat)) for (const pose of Object.keys(P.pose)) {
    el.look = { hair, clothes, hat, pose };
    const on = new Set(groups.filter((g) => g.classList.contains('on')).flatMap((g) => g.getAttribute('data-v')!.split(' ')));
    for (const want of [`hair-${hair}`, `clothes-${clothes}`, `pose-${pose}`, ...(hat === 'none' ? [] : [`hat-${hat}`])]) if (!on.has(want)) throw new Error(`${want} is missing from ${hair}/${clothes}/${hat}/${pose}`);
    n++;
  }
  expect(n).toBe(9 * 8 * 5 * 3);
});

it('picks, changes and undoes a character, all in the project document', async () => {
  const view = await open();
  expect(view.getByText('Pick a character')).toBeTruthy();
  fireEvent.click(view.getByText('Use Riya'));
  expect(session.doc.characters).toMatchObject([{ name: 'Riya', look: { hair: 'waves' } }]);
  fireEvent.click(view.getByRole('button', { name: 'Hair' }));
  fireEvent.click(view.getByRole('button', { name: 'Big curls' }));
  fireEvent.click(view.getByRole('button', { name: 'Colour 3' }));
  expect(session.characters[0].look).toMatchObject({ hair: 'curls', hairColor: '#5a3420' });
  expect(her(view).look.hair).toBe('curls');
  fireEvent.click(view.getByLabelText('Undo')); fireEvent.click(view.getByLabelText('Undo'));
  expect(session.characters[0].look.hair).toBe('waves');
  fireEvent.click(view.getByLabelText('Redo'));
  expect(session.characters[0].look.hair).toBe('curls');
});

it('saves a name and the words on the sign when they are left, and never an empty one', async () => {
  const view = await open([made('a', 2)]);
  const type = (label: string, value: string) => { const i = view.getByLabelText(label) as HTMLInputElement; i.value = value; fireEvent.blur(i); return i; };
  type('Name', 'Asha');
  expect(session.characters[0].name).toBe('Asha');
  expect(type('Name', '  ').value).toBe('Asha');
  fireEvent.click(view.getByRole('button', { name: 'Pose' }));
  type('Words on the sign', 'Sale today');
  expect(session.characters[0].look.sign).toBe('Sale today');
  expect(her(view).shadowRoot!.querySelector('#sign')!.textContent).toBe('Sale today');
});

it('keeps several characters, switches between them, and brings a deleted one back', async () => {
  const view = await open([made('a', 0), made('b', 1)]);
  await choose(uicSelect('Character', view.container), 'a');
  fireEvent.click(view.getByLabelText('Delete Riya'));
  expect(session.characters.map((c) => c.id)).toEqual(['b']);
  fireEvent.click(view.getByLabelText('Undo'));
  expect(session.characters.map((c) => c.id)).toEqual(['a', 'b']);
});

it('View only: she can be tried and exported, and nothing can change her', async () => {
  const view = await open([made('a', 0)], false), before = session.doc;
  expect(view.getByRole('button', { name: 'Happy' })).toBeTruthy();
  for (const gone of ['Hair', 'New character', 'Undo', 'Edit']) expect(view.queryByRole('button', { name: gone })).toBeNull();
  expect(view.queryByLabelText('Name')).toBeNull();
  fireEvent.click(her(view).shadowRoot!.querySelector('#body')!);
  expect(view.queryByLabelText('Clothes')).toBeNull();
  await act(async () => { fireEvent.click(view.getByTitle('Export character')); });
  expect((view.getByLabelText('Code') as HTMLTextAreaElement).value).toContain('<archloom-character');
  expect(session.doc).toBe(before);
  expect((await open([], false)).getByText('No characters have been made in this project yet.')).toBeTruthy();
});

it('exports one piece of code: settings escaped, engine inside, nothing to download', () => {
  const c = { ...made('a', 2), name: 'A --> <b>', bg: 'none' }; c.look = { ...c.look, sign: '"><script>' };
  const code = characterCode(c, SOURCE), host = document.createElement('div');
  host.innerHTML = code;
  expect(host.querySelectorAll('script')).toHaveLength(1);
  expect(host.querySelector('b')).toBeNull();
  expect(JSON.parse(host.querySelector('archloom-character')!.getAttribute('look')!)).toEqual(c.look);
  expect(code).toContain('Made with ARCHLOOM');
  expect(code).not.toMatch(/\ssrc=|@import|import\(/);
  expect(code.replaceAll('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:\/\//);
  expect(characterPage(c, SOURCE).startsWith('<!doctype html>')).toBe(true);
});

it('offers a colour only where it changes something she wears', () => {
  const l = made('a', 0).look;
  expect(colourOf('hat', { ...l, hat: 'none' })).toBeUndefined();
  expect(colourOf('hat', { ...l, hat: 'beanie' })).toBe('accent');
  expect(colourOf('print', { ...l, clothes: 'tee', print: 'plain' })).toBeUndefined();
  expect(colourOf('print', { ...l, clothes: 'coat', print: 'plain' })).toBe('trim');
  expect(colourOf('back', l)).toBe('bg');
});

const says = (body: object, status = 200) => ({ ok: status === 200, status, json: async () => body });
const ask = async (view: ReturnType<typeof render>, label: string, words: string) => {
  fireEvent.change(view.getByLabelText(label), { target: { value: words } });
  await act(async () => { fireEvent.submit(view.getByLabelText(label).closest('form')!); });
};

it('described in words: shown first with what is missing, saved only when used', async () => {
  const { id: _, ...idea } = made('x', 2);
  tutor = jest.fn(async () => says({ character: { ...idea, name: 'Mo', say: 'Big curls.', missing: ['bag'] }, left: 29 }));
  const view = await open();
  expect(view.queryByLabelText('Add a picture')).toBeNull(); // until a paid key is there
  await ask(view, 'Describe a character', ' curls and a bag ');
  expect(JSON.parse(tutor.mock.calls[0][1].body)).toEqual({ words: 'curls and a bag' });
  expect(view.getByRole('status').textContent).toBe("Here is Mo. We don't have this yet: bag. 29 new characters left this month.");
  expect(session.doc.characters ?? []).toEqual([]);
  fireEvent.click(view.getByText('Use Mo'));
  expect(session.doc.characters).toEqual([{ id: expect.any(String), ...idea, name: 'Mo' }]);
});

it('changed in words: one undo step, and a part changed by hand meanwhile stays', async () => {
  const a = made('a', 0);
  let answer!: (r: unknown) => void;
  tutor = jest.fn(() => new Promise((r) => { answer = r; }));
  const view = await open([a]);
  await ask(view, 'Change Riya in words', 'short hair');
  expect(JSON.parse(tutor.mock.calls[0][1].body).from).toEqual({ name: a.name, bg: a.bg, look: a.look });
  fireEvent.click(view.getByRole('button', { name: 'Hat' }));
  fireEvent.click(view.getByRole('button', { name: 'Beanie' }));
  await act(async () => { answer(says({ character: { name: a.name, bg: a.bg, say: '', look: { ...a.look, hair: 'pixie' }, missing: [] }, left: 1 })); });
  expect(session.doc.characters![0].look).toEqual({ ...a.look, hair: 'pixie', hat: 'beanie' });
  expect(view.getByText('Changed. Undo takes it back. 1 change left this month.')).toBeTruthy();
  fireEvent.click(view.getByLabelText('Undo'));
  expect(session.doc.characters![0].look).toEqual({ ...a.look, hat: 'beanie' });
});

it('a refusal is read out, the words stay, and a viewer or a page without the tutor has no box', async () => {
  tutor = jest.fn(async () => says({ error: "You have used this month's AI characters." }, 429));
  const view = await open();
  await ask(view, 'Describe a character', 'curls');
  expect(view.getByRole('alert').textContent).toContain("this month's AI characters");
  expect((view.getByLabelText('Describe a character') as HTMLInputElement).value).toBe('curls');
  view.unmount();
  expect((await open([made('a', 0)], false)).container.querySelector('.v2-ch-ask')).toBeNull();
  tutor = undefined;
  expect((await open([made('a', 0)])).container.querySelector('.v2-ch-ask')).toBeNull();
});
