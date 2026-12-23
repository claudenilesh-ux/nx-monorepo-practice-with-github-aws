# V3.05 Interactive characters: stage 1 (web)

Approved by the developer on 23 December 2026: web only, no AI, no payments, no database change, ends in a pull request to `dev`.
Mock: UI-27 V03 ([desktop](../../ui-design/mocks/UI-27-V03-desktop-pick.png), [phone](../../ui-design/mocks/UI-27-V03-phone.png)).

## What it does

- The studio has a third view, Characters. Pick one of three, or ask for three more (mixed from the parts, no AI).
- Every part and colour can be swapped: hair, face, clothes, print, pose, hat, ears, extra and background.
- Test shows seven feelings and lip sync from a sound file. The file stays in the browser.
- Export gives SVG code (about 42 KB) that needs no other file and makes no request. It carries a "Made with ARCHLOOM" mark.
- Viewers can look, test and export. They cannot change anything.

## How it is stored

The canvas document has an optional `characters` list holding part names, colours, a name and a short sign, at most 40. It holds no drawings.
Save, history, versions and access are the canvas's own. A document without characters is written exactly as before.
An older app build refuses a document that has characters, so a rollback after people have made some needs care.

## Definition of done

| ID | Requirement | Evidence | Status |
|---|---|---|---|
| D1 | A project holds characters; other documents are unchanged | `check-characters.spec.ts` | PASS |
| D2 | Saved and reopened in a real project | Local app, Owner test account, reload | PASS |
| D3 | Mouth follows a sound, then rests; an unreadable file is explained | Local app | PASS |
| D4 | Exported code works on an empty page, offline: draws, feels, speaks | Page opened from disk, no page errors | PASS |
| D5 | Fits 1440x900, 768x1024 and 390x844 | Local app, no sideways overflow | PASS |
| D6 | A viewer has no editing controls and sends no canvas write | Local app, Viewer test account | PASS |
| D7 | Visual sign-off on the built screens | [pick](evidence/01-pick.png), [edit](evidence/02-edit.png), [exported page](evidence/03-exported-page.png), [view-only phone](evidence/04-view-only-phone.png) | NOT RUN (developer) |

Differs from the mock: picking happens in the Characters view, not in the chat, because describing a character in chat needs AI.

Not tested: Safari, Firefox and physical phones. Microphone, video export, React export and the mobile app are later stages.
