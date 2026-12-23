import type { Character } from '@nx-learning/canvas-core';

const attr = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** The code people paste into a page: her settings and the whole engine, so it needs no other file and no request. */
export function characterCode(c: Character, engine: string): string {
  const ground = c.bg === 'none' ? '' : `;background:${c.bg}`;
  return `<!-- ${c.name.replace(/[<>]|--/g, '')}, made with ARCHLOOM. She follows the pointer by herself.
     Feeling: document.querySelector("archloom-character").react("happy", 1500)
     Speech:  document.querySelector("archloom-character").play("hello.mp3")   (after a click, browsers block sound before one) -->
<archloom-character look="${attr(JSON.stringify(c.look))}" style="max-width:560px${ground}"></archloom-character>
<script>
${engine.replace(/<\/(script)/gi, '<\\/$1').trim()}
</script>
`;
}
/** The same code as a page that opens by itself. */
export const characterPage = (c: Character, engine: string) =>
  `<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${attr(c.name)}</title></head>\n<body>\n${characterCode(c, engine)}</body>\n</html>\n`;
