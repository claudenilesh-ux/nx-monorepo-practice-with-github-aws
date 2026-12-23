# ARCHLOOM handbook

ARCHLOOM turns an idea into animated visual content that you can edit, share and export. This handbook shows how it takes your input, makes decisions, draws on the canvas and stays safe. Each part has a picture first, then short notes.

To see what each file in the code is for, open the [file guide](file-guide.md).

## 1. What ARCHLOOM is

ARCHLOOM started as a learning app. It is now growing into a tool for **content creators and web and app developers**, who want animated pictures for their videos, posts and websites. Learning is still one good use.

| Status | What it covers |
| --- | --- |
| **Works today** | AI chat with diagrams, animated stories, a drawing canvas, AI edits, sharing, version history, and export as PNG, JPG, PDF or MP4. On the web: interactive characters that you pick or describe in words, and export as SVG code |

### Everything you can do today

| You want to | How you do it | Who does the work |
| --- | --- | --- |
| Get an explanation | Type, speak or add a document in chat | AI writes it, the app draws it |
| Try something out | Ask “let me try it” for a small simulator | AI writes the data, the app runs it |
| Make an animated story | **Create visual story** | AI writes the plan, the app draws it |
| Get another look | **New design** or **Keep** | App code, no AI |
| Copy a look you like | Add a picture or short video of a design | AI reads its style and colours |
| Draw by hand | Shapes, arrows, pen, text and notes on the canvas | App code, no AI |
| Change a story with words | **Edit with AI** in the Studio | Fixed rules by default, AI is optional |
| Go back | **Undo**, or a named version in **History** | App code and the database |
| Work with others | Share as Editor or Viewer | Project Service |
| Take it out of the app | Export PNG, JPG or PDF on web and iPhone. MP4 works on the web only | Your own device |
| Make a character for a website | Characters in the Studio, on the web only. Pick one or describe it in words, change it, test it, then export the code | AI picks the parts, app code draws them |

## 2. The big picture

![Two apps talk to three services, and a fourth sends emails](images/big-picture.png)

*The big picture: apps, services and databases*

- Each service has one main job. If the AI is down, people can still open and edit projects.
- Each service that keeps data has its own database. No service reads another one’s database.
- When the Diagram or Tutor Service gets a request, it asks the Project Service “may this person do this?” every time.
- Kafka is like a postman. It carries messages between services, so the user does not wait for slow work such as an email.

## 3. One engine for web and phone

![Web and phone share one brain and use two different pens](images/shared-engine.png)

*One shared engine for web and phone*

- The blue boxes are shared. A fix there reaches both apps.
- The shared code never touches the browser or the phone directly. It only says “draw a line here”. Each app gives it a pen that can do that.
- The position of every shape at every moment is worked out in `canvas-core`. So a story plays the same way on web, on iPhone and in an exported video.
- Each app still has its own screens and buttons, so it feels right on that device.
- MP4 export is only on the web. The phone app is built for iPhone.

## 4. From question to answer

![Checks before the AI, and checks again after it](images/question-to-answer.png)

*How a chat question is processed. Blue steps use AI*

**Who decides what?**

- **The AI decides the form.** Our instructions tell it when a table, a flow, a simulator or plain text fits best. A short question gets a short answer.
- **Our code decides the limits.** It can drop a part, shorten it or refuse the request. The AI cannot get around this.
- **The AI sends data, not code.** For example, it sends the line below. The app reads it and draws a real table. Nothing from the AI is ever run as a program.

```json
{"table": {"head": ["SQL", "NoSQL"], "rows": [["Tables", "Documents"]]}}
```

### The 8 AI jobs

The Tutor Service has eight addresses, one for each job. Each has a time limit, so nothing waits forever.

| Address | Job | Time limit |
| --- | --- | --- |
| `answer` | Chat answer, with its diagram | 120 s |
| `lesson` | The plan of an animated story | 90 s |
| `icons` | Small pictures for the story’s cards | 60 s |
| `edit` | Turn “make this orange” into an edit plan | 30 s |
| `transcribe` | Your voice into text | 30 s |
| `reference` | Read the style of a design you like | 20 s |
| `speech` | Text into voice, for videos | 15 s |
| `character` | Pick or change a character’s parts from your words | 30 s |

The two voice jobs work with Groq only, not with Gemini.

## 5. From plan to canvas

![The AI writes the plan, and our code does the drawing](images/plan-to-canvas.png)

*From plan to canvas. Blue steps use AI*

An AI model is good with words but weak at placing things on a page. So the AI never chooses positions or pixels. It writes a line like this, and our code does the rest:

```json
{"say": "First, you press Play.", "add": [{"id": "play", "type": "box", "at": 0, "title": "You press Play"}]}
```

- `say` is what the narrator says. `add` is what appears. `at: 0` means the first place on the page.
- A short story has about 4 steps. A standard one has about 6.
- For animation, the AI only picks a ready-made movement, for example “data moves from left to right”. Our code moves it.
- If you stop, or the time limit passes, a half-made story is not saved to the canvas.
- **Small pictures use a ready-made library too.** The AI is not good at drawing real things such as a bee or a laptop. So it can name one, and our server puts in a finished picture from Fluent Emoji, a free library by Microsoft. The AI draws the rest of the scene.
- The server turns each library picture into normal shapes. So web, phone and exports draw it like any other shape, and the apps download nothing new.

**Which file does which step?** Step 2 is `lesson.ts`. Step 3 is `board.ts`. Step 4 is `designer.ts`. Step 5 is `review.ts` and `plan.ts`. Step 6 is `compile.ts`. Step 7 is `elements.ts` and `anim.ts`. Step 8 is `studio.ts` and `emoji.ts`.

### Interactive characters

A character is different from a story. It lives on a website, looks at the mouse pointer, blinks, shows feelings and speaks.

![One small file draws the character in the app and on any website](images/characters.png)

*How interactive characters work*

- **AI picks, our code draws.** We drew all the parts. You can choose them by hand, or write “a doctor with a grey bun and round glasses”. The AI answers only with names of parts and colours.
- **Every AI choice is checked.** A part name that we don’t have is ignored. If more than half of the names are wrong, the whole answer is refused.
- **You can also change a character in words.** For example: “give her short red hair”. Only those parts change, and one Undo takes it back.
- **It is honest about missing parts.** If you ask for a backpack, the app says “We don’t have this yet: backpack”.
- **There is a monthly limit.** Each person gets 30 new AI characters and 300 AI changes. Redis counts before the AI is called, and a failed try is given back. If the count cannot be read, the AI is not called.
- **We save choices, not drawings.** For example: `"hair": "bob", "top": "#d9572f"`. This keeps the saved data small, and Undo, history and access work as they do for the canvas.
- **Lip sync is maths.** The browser reads how loud the sound is and which vowel shape it has, then moves the mouth. The sound file is not uploaded or saved.
- A project can hold up to 40 characters. A Viewer can test and export them, but not change them.
- The exported code carries a small “Made with ARCHLOOM” mark.
- This feature is on the web. The phone app does not have it.

## 6. How the app learns

![Each story teaches the designer what works and what you like](images/how-it-learns.png)

*How the whiteboard designer learns*

**The AI model itself does not learn from users.** Groq or Gemini stays the same. What learns is our own code, by keeping small notes on your device.

| What it remembers | How it learns | What it changes |
| --- | --- | --- |
| Design taste | Its own scores, plus **Keep** and **New design** | Which looks it tries more often |
| A design you showed it | You add a picture or video, and AI reads the style | New stories follow that look |
| Small pictures already drawn | It keeps the last 40 | The same idea is reused, with no new AI call |

- These notes stay on one device. Your phone does not know what your laptop learned.
- You can clear them all in Settings.
- This is a search with scoring and memory, not machine learning training.

## 7. How edits work

There are two ways to edit. Both change the same document.

**By hand.** You move, resize, recolour or type on the canvas. The change shows at once, goes into Undo, and is saved a moment later. No AI is used.

**With words.** You press **Edit with AI** in the Studio:

![Nothing changes until you press Apply](images/safe-edits.png)

*How Edit with AI works*

- **The name says AI, but the default planner is fixed rules in our code.** It understands common requests. A real AI planner is also built, but it is switched off until the developer approves it.
- **The plan is only data.** For “make this orange” it looks like this: `{"op": "setStyle", "target": {"elements": ["a1"]}, "style": {"fill": "#ff8800"}}`.
- **The guard does not trust the planner.** It checks that only the part you selected has changed.
- If someone changes the canvas while you look at the preview, the app asks you to check again.
- Undo remembers up to 100 steps while the project is open.

## 8. How saving works, and where data lives

![A save has three possible endings, and none loses your work](images/auto-save.png)

*How auto-save works*

The number is called a **revision**. It is not live editing like Google Docs. Two people can work on one project, but the second save is asked what to do.

| Data | Where it is kept | Main table |
| --- | --- | --- |
| Project name and owner | Project database | `Project` |
| Members and roles | Project database | `ProjectCollaborator` |
| Events waiting to be sent | Project database | `ProjectOutbox`, `ProjectLifecycleOutbox` |
| The canvas, as one JSON document | Canvas database | `CanvasDocument` |
| Each person’s private chat | Canvas database | `Board` |
| Named versions, up to 50 per project | Canvas database | `CanvasVersion` |
| Email jobs | Notification database | `NotificationJob` |
| Unsaved drafts and what the app learned | Your device | None |
| Email and sign-in details | Clerk, an outside company | None |

Your chat is private. If you share a project, the other person sees the canvas, not your chat.

## 9. Sharing and emails

![Sharing is instant and the email comes later](images/sharing.png)

*How sharing works*

1. You type a friend’s email and pick Editor or Viewer. The friend must already have an account.
2. The Project Service saves the new member **and** a note that says “send an email” in one step. Either both are saved, or neither is.
3. A small worker reads the note and gives it to Kafka.
4. The Notification Service checks that the friend still has access, then sends the email.

Saving the note together with the change is called the **outbox pattern**. If Kafka is down, the note waits safely in the database.

Deleting a project works in the same way. The Project Service sends a “project deleted” event, and the Diagram Service then removes the canvas, chats and versions.

## 10. Evals and observation

**An eval is an exam for the AI.** Normal tests check code that gives the same result every time. AI gives a different answer each time, so we ask fixed questions and score the answers.

![If a feature misses its target score, it stays off](images/ai-quality-test.png)

*How AI quality is tested*

| What was tested | Result | Decision |
| --- | --- | --- |
| Chat answers, scored out of 5 | Average went from 2.6 to 4.4 | Live |
| Does the answer use the right form (text, table, diagram)? | 13 of 13 | Live |
| Practice panels made by AI | 13 of 20, target was 16 | Switched off |

The 2.6 and 4.4 scores were given by an AI reviewer, not by real users.

**Observation means seeing what the app is doing while it runs.**

- **AI log.** Every AI call writes one line: which model, how long it took, how many tries, and whether it worked. It never writes the question, the answer or a key.
- **Waiting events log.** Every 60 seconds, the Project Service writes how many events are waiting for Kafka and how old the oldest one is.
- **Health check.** The Diagram, Tutor and Notification services have a `/health` address that says “I am running”.

## 11. When something fails

The main rule is simple: **keep the user’s work, tell the truth, and never guess.**

| What fails | What the app does |
| --- | --- |
| The AI is busy | For a story, it waits 2 seconds, then 5 seconds, and tries again |
| The daily AI limit is finished | It shows a clear message. It does not switch to another AI company by itself |
| The AI takes too long | It stops waiting. The canvas is not changed |
| The AI sends one broken line | That line is dropped, and the rest is used |
| A diagram in chat fails | You keep the text answer and see “No diagram this time” |
| No whiteboard design is good enough | It uses a ready-made layout |
| The internet stops | Your draft stays on the device, and saving is tried again |
| Two people save the same canvas | The second person chooses: load the latest, or keep mine |
| Kafka stops | Events wait in the database and are sent later |
| Redis stops | Finding a person to share with stops, and so do AI characters. Everything else works |
| An email fails | It is tried up to 3 times. If we cannot know whether it was sent, it is not sent again |
| The Project Service stops | Other services refuse requests, because they cannot check who has access |

**What protects your work:** drafts on your device, Undo, and named versions that you can restore.

## 12. Security

![Every AI request passes five checks before the AI is called](images/security-checks.png)

*The checks in the Tutor Service*

| Danger | Protection |
| --- | --- |
| Stolen passwords | There are no passwords. You sign in through Clerk with an email code. On the web you can also use Google |
| A stranger guesses a project link | The server says “not found”, so they do not even learn that it exists |
| A fake service calls another service | Services show each other signed passes, called tokens. Each one has its own key |
| AI keys are stolen from the browser | The keys stay on the server. The browser and phone never get them |
| A pasted text says “ignore your rules” | The AI is told to treat pasted text only as content. Our code also checks its output |
| The AI writes something harmful | Its output is only data. It is never run as code |
| Someone sends thousands of AI requests | 10 heavy and 60 light requests per minute for each user |
| A secret is added to the code by mistake | A scanner called Gitleaks checks every pull request |

## 13. Performance

The idea behind every item is the same: **do less work, or do it later.**

| Problem | What we did | Result |
| --- | --- | --- |
| Waiting for a full AI answer feels slow | Show the words as they arrive | You start reading early |
| Home was heavy with many projects | Show the 6 latest, and 10 per page in the full list | With 150 projects, about 1,270 page elements became about 120 |
| The canvas kept drawing behind the chat | Let it rest when nobody sees it | About 70% less background drawing |
| Light and shadow slowed the phone app | Draw each still picture once and reuse it | 55 frames a second fell to 29, then rose to 59 |
| Trying many designs could freeze the page | Take a short pause every 12 milliseconds | The page still reacts. Best fit adds about 1 second |
| Making videos on a server costs money | Make exports on the user’s own device | No video server is needed |
| Large canvases could slow everything | Limits: 4 MB and 10,000 shapes per project | One project cannot grow without end |

These numbers come from the project’s own notes. The phone numbers were measured on an iPhone simulator, not a real iPhone.

## 14. How a new feature is built

![Nothing is built before you approve the plan](images/feature-workflow.png)

*How a new feature is built*

1. Write a short plan, called a spec. For a new screen, also make a picture of it.
2. The developer approves the plan.
3. Build it on a separate branch, and run its tests on your computer.
4. Open a pull request. GitHub runs automatic checks: a secret scan, code checks and unit tests for many of the projects.
5. When everything is green, it is merged into the `dev` branch.

To start everything on your computer, run `npm run dev:archloom -- --local`.

## 15. Small dictionary

| Word | Simple meaning |
| --- | --- |
| Frontend | The part you see and touch |
| Backend | The part that works behind the screen |
| Service | A small backend program with one main job |
| API | The way two programs talk to each other |
| Database (PostgreSQL) | The place where data is kept safely |
| JSON | A simple way to write data as text, with names and values |
| Token | A signed pass that proves who you are |
| LLM | An AI model that reads and writes text, such as Gemini |
| Prompt | The instructions we send to the AI |
| Streaming | Sending an answer in small pieces, not all at the end |
| Eval | An exam for the AI, with fixed questions and a score |
| Kafka | A postman that carries messages between services |
| Outbox | A list of messages kept in the database until Kafka takes them |
| Redis | A very fast counter. It limits share requests and AI characters |
| Rate limit | How many requests one person can make in a minute |
| Revision | A number that grows by one after every save |
| Clerk | The company that handles sign in |
| Canvas | The board where the story is drawn |
| Skia | The tool that draws on the phone |
| Monorepo | One place that holds the code of all our apps |
| Branch | A separate copy of the code for new work |
| Pull request | Asking to add your new code to the main work |
