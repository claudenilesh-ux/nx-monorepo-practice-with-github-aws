# File guide

This page tells you what each folder and each important file is for. You do not need to learn every file. Learn the folders first, then the files marked in **bold**.

All the code is in one place, called a **monorepo**. `apps` holds programs that run. `libs` holds shared code that the programs use.

```
archloom/
  apps/
    next-app/              the web app
    mobile/                the iPhone app
    express-api/           Project Service: projects, members, sharing
    diagram-service/       saves the canvas, chat and versions
    tutor-service/         talks to the AI
    notification-service/  sends emails
  libs/
    canvas-core/           the shared engine: thinks and draws
    canvas-web/            canvas and chat for the browser
    canvas-sync/           loads and saves
    canvas-react/          steps for Edit with AI
    tutor-api/             calls the Tutor Service
    service-auth/          signed passes between services
    shared-ui/             buttons, menus and other small parts
  docs/                    plans and rules
  tools/                   helper scripts
  compose.yaml             starts the databases, Kafka and Redis
```

## Where do I look?

| I want to understand | Open this file |
| --- | --- |
| How a chat answer is made | `apps/tutor-service/src/ai/answer.ts` |
| How a story is written | `apps/tutor-service/src/ai/lesson.ts` |
| How the whiteboard design is chosen | `libs/canvas-core/src/lib/designer.ts` |
| How shapes are drawn | `libs/canvas-core/src/lib/elements.ts` |
| How Edit with AI stays safe | `libs/canvas-core/src/lib/guard.ts` |
| How auto-save works | `libs/canvas-sync/src/lib/canvas-sync.ts` |
| How sharing works | `apps/express-api/src/app/projects/projects.service.ts` |
| How AI quality is tested | `apps/tutor-service/eval/answer-eval.ts` |

## Shared engine: `libs/canvas-core/src/lib`

This is the most important folder. Web and phone both use it.

**Thinking and planning**

| File | What it is for |
| --- | --- |
| **`session.ts`** | One private chat, and sending its questions |
| **`board.ts`** | Checks each line of the AI’s story and holds the named styles |
| **`designer.ts`** | Makes, scores and picks a whiteboard design |
| `plan.ts` | Measures ready-made pages and repairs them |
| `review.ts` | Finds mistakes, such as overlapping cards or cut text |
| `answer.ts` | The parts a chat answer can have, such as text, table or quiz |
| `demo.ts` | Runs diagrams and practice panels in chat |
| `memory.ts` | What the app remembers on this device |
| `design.ts` | The look taken from a design you showed |
| `exportAsk.ts` | Understands “export it as PDF” without AI |

**The document and editing**

| File | What it is for |
| --- | --- |
| **`document.ts`** | The rules for the one JSON document of a project |
| **`canvas-session.ts`** | Keeps the open canvas and makes every change to it |
| `compile.ts` | Turns a finished story into the document |
| `history.ts` | Undo and Redo |
| `edit-plan.ts` | The 11 actions an AI edit may use |
| `ops.ts` | Carries out those actions on a copy |
| **`guard.ts`** | Checks that nothing outside your selection changed |
| `scenes.ts` | Lists the scenes of a story for the Studio |
| `identity.ts` | Keeps the same ID for each shape after a save |
| `restore.ts`, `migrate.ts` | Bring back old versions and old projects |
| `character.ts` | The list of character parts, colours and limits. It also checks what the AI picked |

**Drawing and motion**

| File | What it is for |
| --- | --- |
| **`elements.ts`** | Draws every shape, card, arrow and text |
| `anim.ts` | Ready-made movements, such as data moving in a line |
| `timeline.ts` | Decides when each thing appears and is spoken |
| `camera.ts` | Zoom and move |
| `finish.ts` | Adds light and soft shadow |
| `stage.ts` | Draws the background of some styles |
| `reel.ts` | Scenes for the Code Reel style |
| `icons.ts`, `catalog-icons.ts` | The built-in icons |
| `compose.ts` | Builds a small picture from simple shapes |
| `shapes.ts` | Shared description of a page and its pictures |
| `catalog.ts` | Boxes for system design, such as server or database |
| `pdf.ts` | Makes a PDF file |

## Other shared folders

| File | What it is for |
| --- | --- |
| **`canvas-sync/canvas-sync.ts`** | Auto-save, retry, drafts and conflicts |
| `canvas-sync/canvas-api.ts` | Calls the Diagram Service for the canvas |
| `canvas-sync/board-api.ts`, `board-sync.ts` | Load and save the private chat |
| `canvas-sync/projects-api.ts` | Calls the Project Service |
| `canvas-sync/device-cache.ts` | Keeps small data on the device |
| **`canvas-react/studio-edit.ts`** | The steps of Edit with AI: ask, preview, apply |
| `tutor-api/client.ts` | Calls the Tutor Service and explains errors |
| `canvas-web/Whiteboard.tsx` | The canvas on the web |
| `canvas-web/Chat.tsx` | The chat on the web |
| `canvas-web/Parts.tsx` | Shows each part of a chat answer |
| `canvas-web/Demo.tsx` | Shows a diagram or simulator in chat |
| `canvas-web/frame.ts` | Draws one moment of the canvas in the browser |
| `canvas-web/exporter.ts`, `video.ts` | Make PNG, PDF and MP4 files |
| `service-auth` | Checks signed passes between services |
| `notification-events` | The form of the messages sent through Kafka |
| `project-data` | Rules for project names |
| `design-tokens` | Colours, spacing and the logo |
| `shared-ui`, `shared-sections` | Reusable buttons, menus and sidebars |

## Web app: `apps/next-app/src`

| File | What it is for |
| --- | --- |
| `proxy.ts` | Checks sign in before a page opens |
| `app/(workspace)/page.tsx` | The Home address `/` |
| `app/(workspace)/p/[projectId]/page.tsx` | The address of one project |
| **`app/editor/editor.tsx`** | The main workspace: list, open and close projects |
| `app/editor/share-dialog.tsx` | The Share window |
| `app/editor/use-project-access.ts` | Asks what you may do in this project |
| `app/_components/auth-layout/` | The sign-in screens |
| **`app/ui-v2/canvas-workspace.tsx`** | One open project: chat and canvas together |
| `app/ui-v2/personal-home.tsx` | The Home page |
| `app/ui-v2/creator-studio.tsx` | The Studio, where you edit scenes |
| `app/ui-v2/studio-edit.tsx` | The Edit with AI box |
| `app/ui-v2/canvas-tools.tsx` | Drawing tools |
| `app/ui-v2/canvas-history.tsx` | Named versions |
| `app/ui-v2/settings-dialog.tsx` | Settings |
| `app/ui-v2/characters.tsx` | The Characters screen: describe, pick, change and test |
| `app/ui-v2/character-export.ts` | Builds the code you paste into a website |
| `../public/characters/archloom-character.js` | Draws and moves a character. The export is this same file plus your choices |

## iPhone app: `apps/mobile/src`

| File | What it is for |
| --- | --- |
| **`app.tsx`** | Starts the app and joins the chat and canvas screens |
| `auth.tsx` | Sign in |
| `projects.tsx`, `sidebar.tsx` | Project list and side menu |
| `chat.tsx`, `parts.tsx`, `demo.tsx` | The chat and its answers |
| **`board.tsx`** | The canvas screen |
| **`skia-surface.ts`** | The phone’s “pen”. It turns our draw commands into Skia |
| `story.tsx` | The Create visual story sheet |
| `studio.tsx` | Edit scenes on the phone |
| `export.ts` | PDF and picture export |
| `voice.tsx` | Speak instead of typing |
| `history.tsx`, `settings.tsx` | Versions and settings |
| `platform.ts` | Phone-only things, such as storage and network |

## AI service: `apps/tutor-service`

| File | What it is for |
| --- | --- |
| `src/main.ts` | Starts the service |
| **`src/routes.ts`** | Checks each request, then sends it to the right AI job |
| `src/rate-limit.ts` | Stops too many requests |
| **`src/ai/answer.ts`** | Chat answers |
| **`src/ai/lesson.ts`** | Visual stories |
| `src/ai/demo.ts` | Diagrams inside chat |
| `src/ai/studio.ts` | Small pictures for cards |
| `src/ai/edit.ts` | Turns an edit request into a plan |
| `src/ai/reference.ts` | Reads the style of a design you show |
| `src/ai/speech.ts`, `transcribe.ts` | Text to voice, and voice to text |
| `src/ai/key.ts` | Chooses Groq or Gemini and keeps the key |
| `src/ai/usage.ts` | Writes the AI log |
| `src/ai/rehearsal.ts` | Saved answers for testing without AI |
| `eval/answer-eval.ts` | The exam for chat answers |
| `src/ai/emoji.ts` | Ready-made pictures of real things, turned into normal shapes |
| `src/ai/character.ts` | Asks the AI to pick or change a character’s parts from words |

## Project Service: `apps/express-api`

| File | What it is for |
| --- | --- |
| `src/main.ts` | Starts the service |
| `src/app/projects/projects.routes.ts` | The addresses for projects and sharing |
| **`src/app/projects/projects.service.ts`** | The rules: create, share, delete, who may do what |
| `src/app/projects/diagram-access.ts`, `tutor-access.ts` | Answer “may this person open this project?” for other services |
| `src/app/redis/sliding-window-limiter.ts` | Counts sharing lookups |
| **`src/outbox-publisher.ts`** | Sends waiting sharing events to Kafka |
| `src/lifecycle-publisher.ts` | Sends “project deleted” events |
| `prisma/schema.prisma` | The database tables |
| `src/app/projects/character-meter.ts` | Counts each person’s AI characters for the month, in Redis |

## Diagram Service: `apps/diagram-service/src`

| File | What it is for |
| --- | --- |
| `canvas-routes.ts` | The addresses for the canvas and versions |
| **`canvas-store.ts`** | Saves the canvas and compares the revision number |
| `canvas-document.ts` | Checks that the canvas data is correct |
| `board-routes.ts`, `board-store.ts` | Save each person’s chat |
| `guards.ts`, `access-client.ts` | Check who may read or edit |
| `deletion-worker.ts` | Removes data after a project is deleted |
| `diagram-routes.ts`, `diagram-store.ts` | Old projects from before the new canvas |

## Notification Service: `apps/notification-service/src`

| File | What it is for |
| --- | --- |
| **`consumer.ts`** | Reads sharing events from Kafka |
| `consumer-store.ts` | Saves each event once, even if it arrives twice |
| **`delivery-worker.ts`** | Sends the email jobs |
| `delivery-policy.ts` | Decides when to try again and when to stop |
| `smtp-adapter.ts` | Sends a real email |
| `mock-provider.ts` | Pretends to send, for testing |
| `email-template.ts` | The text and look of the email |
| `failure-publisher.ts` | Reports emails that failed and events that could not be used |

## Files at the top

| File or folder | What it is for |
| --- | --- |
| `package.json` | The commands and the packages we use |
| `nx.json` | Settings for the monorepo |
| `compose.yaml` | Starts the databases, Kafka and Redis on your computer |
| `.github/workflows/ci.yml` | The automatic checks on every pull request |
| `docs/context/feature-specs/` | The plan for each feature |
| `CLAUDE.md`, `AGENTS.md` | Rules for AI coding tools |
| `tools/dev-archloom.cjs` | Starts the whole app with one command |

Test files end with `.spec.ts`. They sit beside the file they test. `apps/angular-app` is a separate project and ARCHLOOM does not use it.
