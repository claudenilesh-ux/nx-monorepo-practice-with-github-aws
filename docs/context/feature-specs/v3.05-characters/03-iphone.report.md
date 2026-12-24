# V3.05 Interactive characters: the iPhone app

Asked for by the developer on 24 December 2026: the approved web work goes to the mobile app as well.
Mock: UI-27 V03 ([phone](../../ui-design/mocks/UI-27-V03-phone.png)).

## What it does

- The sidebar has a new entry, Characters. It opens as a sheet, like the Studio. The other screens are not changed.
- Pick one of three, describe one in words, swap parts and colours, change her in words, undo, redo and delete.
- Test shows the feelings and lip sync from a sound file. The file stays on the phone.
- Export shares the same code or page as the web, through the iOS share sheet.
- Viewers can look, test and export.

## How it works

- One engine: the phone runs `apps/next-app/public/characters/archloom-character.js` itself. `character-dom.ts` stands in for the
  few browser parts it uses, and `character-view.tsx` draws its tree with Skia. A change to the web's drawing reaches the phone.
- The editor's rules, the AI words and the export moved from the web app to `canvas-core`, so both apps use one copy.
- No new dependency, no database change, no service change.

## Differs from the web

- Any other colour is typed as `#rrggbb`: the phone has no colour picker of its own.
- Sound is analysed in short pieces while it plays, because the phone cannot read a whole MP3 first. Moods are not guessed from it.
- `EXPO_PUBLIC_CHARACTER_PICTURES=on` shows the picture button; off by default, as on the web.

## Found and fixed in the simulator

- Her mouth ran 0.4 to 0.8 s late: the sample rate was guessed wrong at the start of a file. A new test covers it.
- A picked file that iOS could not hand over failed without a message. It now says the file could not be read.
- The part panels opened slowly, because every small picture was drawn first. They are now drawn one at a time.
- Whiteboard text sat lower than on the web, so row names touched the cards in a Pipeline story. The phone's painter now places
  text by the em square, as a browser does (`skia-surface.ts`). This moves text on every board and export made on the phone.
- A canvas download drew animated pictures at second 0, so many panels were empty. The phone now draws them at 4.5 s
  (`export.ts`). The web's canvas download has the same fault (`drawnFilm`) and is not changed here.
- A colour changed in the Studio could not be undone, and Redo could wipe it. It is now one undo step (`studio.tsx`).

## Definition of done

| ID | Requirement | Evidence | Status |
|---|---|---|---|
| D1 | The web's engine file runs on the phone code: every part, bad settings, feelings, lip sync | `apps/mobile/scripts/character-engine.test.mjs`, 7 of 7 | PASS |
| D2 | She is drawn as on the web | 9 looks drawn by the phone's painter with Skia's web build in Node (without the words on the sign) | PASS |
| D3 | The web did not change | `characters.spec.tsx` 11 of 11, `check-characters.spec.ts` 8 of 8, type checks | PASS |
| D4 | The screen works in the iPhone simulator: pick, change, save, reopen, test, sound, export | iPhone 17 Pro simulator, Expo Go, 24 December 2026: created from words, Hair and Clothes changed, undone, saved and still there after a restart; feelings; `nila-hello.m4a` played with her mouth within 0.01 s of the player's time; the share sheet opened with `nila.html`. Deleted and restored with Undo delete | PASS |
| D5 | The board, chat and Studio look and work as before | Same simulator: sample stories made from chat, drawn with steps 01 to 07 in order and row names inside their bands. Studio: played, scene length previewed, applied, saved and undone, colour changed and undone. Canvas downloaded as PNG and PDF, both files opened and checked. Not run: AI edits (no live AI calls), moving scenes (refused for this kind of story, as designed) | PASS |
| D6 | A physical iPhone, Android | | NOT RUN |
