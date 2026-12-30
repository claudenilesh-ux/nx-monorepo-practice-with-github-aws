// Rehearsal: with the Settings "Rehearse" switch on (development builds only) /api/lesson skips the AI and plays back a canned reply, one JSON line
// at a time, through the real pipeline (cleaning, layout brain, review, drawing, playing). It trains and tests the app
// when no provider is reachable (quota used up), and it carries the replies that went wrong live, as a model sends them:
// ordinary boxes in Creative mode, a long hyphenated word, eight parts for a six-card page.
// Ask "versus", "mindmap" ... (any style id) for that style's sample lesson, "instagram" for the messy one, "transformer" or "attention" for the Transformers explainer,
// "volcano", "water", "coffee", "kafka", "moon" or "sleep" for a story the board designer draws its own way each time; anything else plays the whiteboard sample.
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { SAMPLES } from "../../../../libs/canvas-core/src"; // samples live in this lib so the server never imports scripts/
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { isStyle } from "../../../../libs/canvas-core/src";

// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { compose } from "../../../../libs/canvas-core/src";
import { withEmoji } from "./emoji";
import { storyAbout } from "./rehearsal-stories";

// a reply as the model writes it: loose JSON, checked later by the real pipeline
type Reply = { style: string; title: string; subtitle: string; steps: { say: string; add: unknown[] }[] };

export const rehearsing = () => process.env.NODE_ENV !== "production"; // never in a production build

const box = (id: string, at: number, title: string, sub: string, icon?: string) => ({ id, type: "box", at, title, sub, ...(icon && { icon }) });
// "System design of Instagram" as Gemini answered it: 8 parts, an arrow label that is one long word, wordy cards
const INSTAGRAM: Reply = { style: "whiteboard", title: "Instagram System Design", subtitle: "Sharing photos and videos with millions instantly", steps: [
  { say: "You open the app and it talks to the API gateway, which is the front door for every request your phone makes.", add: [box("client", 0, "Client App", "Uploads and views the feed", "phone"), box("gw", 1, "API Gateway", "Routes requests safely", "server"), { type: "link", from: "client", to: "gw", label: "HTTPS" }] },
  { say: "A new photo goes to the upload service, which processes it and stores the file in object storage.", add: [box("up", 2, "Upload Service", "Processes new media", "gear"), box("obj", 5, "Object Storage", "Stores photos and clips", "cloud"), { type: "link", from: "gw", to: "up", label: "post photo" }, { type: "link", from: "up", to: "obj", label: "store file" }] },
  { say: "Details like captions and likes go to the metadata database.", add: [box("meta", 4, "Metadata DB", "Saves captions and likes", "database"), { type: "link", from: "up", to: "meta", label: "save info" }] },
  { say: "The feed service pre-computes each follower's timeline so your feed opens instantly.", add: [box("feed", 3, "Feed Service", "Precomputes user feeds", "robot"), { type: "link", from: "gw", to: "feed", label: "fetch feed" }, { type: "link", from: "feed", to: "meta", label: "fan-out" }] },
  { say: "A global CDN keeps popular pictures close to every user, so they download quickly.", add: [box("cdn", 6, "Global CDN", "Caches media near users", "globe"), { type: "link", from: "obj", to: "cdn", label: "replicate" }] },
  { say: "Hot timelines live in a Redis cache so the database is not asked again and again.", add: [box("redis", 7, "Redis Feed Cache", "Delivers the feed in under 10ms", "database"), { type: "link", from: "feed", to: "redis", label: "cache" }] },
  { say: "That is the whole idea.", add: [{ type: "footer", text: "Precomputed feeds and edge caching deliver instant social media." }] },
] };
// the same topic in Creative mode, the way a model that ignores "scene" answers: ordinary boxes and arrows
const INSTAGRAM_CREATIVE: Reply = { style: "creative", title: "Instagram System Design", subtitle: "How photos reach billions", steps: [
  { say: "Every photo starts on your phone and travels through a front door called the API gateway.", add: [box("client", 0, "Client App", "Mobile and web"), box("gw", 1, "API Gateway", "Front door")] },
  { say: "Photos are stored in object storage, and a CDN copies them close to viewers.", add: [box("obj", 2, "Object Storage", "Stores the files"), box("cdn", 3, "Global CDN", "Fast delivery"), { type: "link", from: "obj", to: "cdn" }] },
  { say: "Instagram serves two billion people every month.", add: [{ id: "users", type: "stat", at: 4, value: "2B", label: "monthly users" }] },
  { say: "Feeds are built ahead of time, so opening the app feels instant.", add: [{ id: "tips", type: "list", at: 5, title: "Why it is fast", points: ["Precomputed feeds", "Redis cache", "CDN edges"] }, { type: "footer", text: "Build the feed before it is asked for." }] },
] };

// "how does a transformer work" in Creative mode, written by hand the way the model should answer the Transformers
// explainer video's material (scripts/fixtures/transformer-material.txt): one recipe or widget per scene, attend at the core
const TRANSFORMER: Reply = { style: "creative", title: "How a Transformer reads", subtitle: "Attention, the one formula behind modern AI", steps: [
  { say: "Almost every AI model you use today runs on one formula. Since 2022 the number of models built on it has grown every single year.", add: [{ id: "hook", type: "scene", at: 0, kicker: "Did you know", head: "One formula runs modern AI", green: "One formula", bg: "mint", anim: { kind: "graph", label: "models built", values: [12, 30, 70, 140, 260], unit: "" } }] },
  { say: "That formula is attention. Its core is one line: softmax of Q times K, divided by the square root of d, times V.", add: [{ id: "core", type: "scene", at: 0, kicker: "The architecture", head: "The Transformer core", green: "Transformer", bg: "peach", widget: { kind: "code", title: "attention", lang: "python", lines: ["scores = Q @ K.T / sqrt(d_k)", "weights = softmax(scores)", "out = weights @ V"] } }] },
  { say: "Before 2017, models read one word at a time. By the ninth word, the first word keeps only about a fifth of its memory, so the start of the sentence fades away.", add: [{ id: "fade", type: "scene", at: 0, kicker: "Before 2017", head: "Memory fades", green: "fades", bg: "mint", anim: { kind: "gauge", label: "first word", value: 20, unit: "%" } }] },
  { say: "In 2017 Google published Attention Is All You Need. One Transformer block stacks attention, add and norm, and a feed forward layer.", add: [{ id: "paper", type: "scene", at: 0, kicker: "2017", head: "Attention Is All You Need", green: "Attention", bg: "peach", anim: { kind: "layers", layers: ["Attention", "Add+Norm", "FeedFwd", "Dot-Prod"] } }] },
  { say: "The old way took one step per word. A Transformer reads the whole sentence in a single step, and every word connects to every other word at once.", add: [{ id: "once", type: "scene", at: 0, kicker: "All at once", head: "Every word sees every word", green: "every word", bg: "mint", anim: { kind: "links", words: ["The", "animal", "street", "it"], focus: 3 } }] },
  { say: "Read this: the animal didn't cross the street because it was tired. Does it mean the animal or the street? The model has to decide.", add: [{ id: "puzzle", type: "scene", at: 0, kicker: "Self-attention", head: "Animal or street?", green: "Animal", bg: "peach", anim: { kind: "slider", left: "animal", right: "street", value: 50 } }] },
  { say: "Every word makes three vectors. The query is what it looks for, the key is what it offers, and the value is its meaning.", add: [{ id: "qkv", type: "scene", at: 0, kicker: "Query, key, value", head: "Every word asks and answers", green: "asks", bg: "mint", anim: { kind: "bloom", core: "it", tips: ["Query", "Key", "Value"] } }] },
  { say: "It sends its query to every key. Softmax turns the scores into weights: animal gets sixty four percent, tired twenty six, and the rest almost nothing.", add: [{ id: "scores", type: "scene", at: 0, kicker: "The scores", head: "It looks at every word", green: "every word", bg: "peach", anim: { kind: "attend", words: ["The", "animal", "didnt", "cross", "the", "street", "because", "it", "was", "tired"], focus: 7, to: [{ at: 1, pct: 64 }, { at: 9, pct: 26 }, { at: 3, pct: 2 }] } }] },
  { say: "Real models repeat this block ninety six times, and learn from about fifteen trillion tokens of web pages, books and code.", add: [{ id: "scale", type: "scene", at: 0, kicker: "At scale", head: "96 layers deep", green: "96 layers", bg: "mint", widget: { kind: "number", value: "96", label: "attention layers" } }] },
  { say: "So it now points to animal. The model picked the right word by weighing all of them at once.", add: [{ id: "result", type: "scene", at: 0, kicker: "The result", head: "It means the animal", green: "the animal", bg: "peach", anim: { kind: "focus", items: ["The", "animal", "street", "tired"], pick: 1 } }] },
  { say: "Attention lets every word weigh every other word.", add: [{ type: "footer", text: "Every word weighs every other word" }] },
] };

// Creative with drawings, as the illustrator would send them (studio.ts format: emoji parts and plain shapes, never an AI call here)
type Part = Record<string, unknown>;
const draw = (...parts: Part[]) => withEmoji(compose(parts));
const em = (of: string, w: number, x: number, y: number, move?: string): Part => ({ s: "emoji", of, w, x, y, ...(move && { move }) });
const BEES: Record<string, () => unknown[]> = {
  hook: () => draw({ s: "ellipse", w: 90, h: 16, x: 50, y: 90, fill: "#7cbf6b" }, em("🌻", 42, 26, 66), em("🌷", 26, 52, 76), em("🌼", 24, 74, 78), em("🐝", 34, 68, 32, "bob")),
  carry: () => draw({ s: "ellipse", w: 90, h: 14, x: 50, y: 90, fill: "#7cbf6b" }, { ...em("🌻", 40, 22, 68), id: "from" }, { ...em("🌷", 38, 80, 70), id: "to" }, { s: "circle", w: 4, fill: "#ffc23d", n: 5, move: "flow from:from to:to" }, em("🐝", 40, 50, 34, "bob")),
  crops: () => draw({ s: "ellipse", w: 92, h: 14, x: 50, y: 88, fill: "#c98f5a" }, em("🍎", 46, 34, 62), em("🍓", 32, 68, 70), em("🥑", 30, 62, 34, "bob"), em("🐝", 20, 86, 20, "bob")),
  help: () => draw({ s: "ellipse", w: 90, h: 16, x: 50, y: 90, fill: "#7cbf6b" }, em("🏡", 52, 46, 54), em("🌷", 22, 16, 80), em("🌻", 26, 80, 74), em("🐝", 20, 80, 26, "bob")),
};
// a story told with places and people (V3.06 stage 2), as the lesson prompt asks for it; one scene has the illustrator's drawing in it
const scene = (id: string, kicker: string, head: string, green: string, more: Part) => ({ id, type: "scene", at: 0, kicker, head, green, ...more });
const PARCEL: Reply = { style: "creative", title: "How a parcel reaches you", subtitle: "Four stops between one tap and your door", cast: [{ as: "Mia", look: "woman", hair: "ponytail", wear: "hoodie" }, { as: "Sam", look: "man", hair: "short", wear: "jacket" }], steps: [
  { say: "Mia has finished her last book. She wants a new one, and she does not want to leave the sofa.", add: [scene("want", "It starts at home", "Mia wants a new book", "new book", { stage: { place: "home", who: [{ as: "Mia", act: "think" }] } })] },
  { say: "So she taps one button on her phone. That tap wakes up a chain of people and machines.", add: [scene("tap", "One tap", "The order is placed", "order", { stage: { place: "phone", signs: ["Book shop"], props: ["books"], button: "Buy now", who: [{ as: "Mia" }] } })] },
  { say: "The parcel does not come straight to her. It stops at the shop, then at a sorting hall, then at a depot near her street.", add: [scene("route", "The long way", "Four stops, one parcel", "Four stops", { stage: { place: "map", stops: ["Shop", "Sorting hall", "Depot", "Mia's home"] } })] },
  { say: "At the sorting hall a scanner reads the label. It decides in less than a second which van the parcel belongs to.", add: [scene("scan", "Sorting hall", "The label picks the van", "label", { idea: "a van being loaded with parcels", pic: draw(em("🚚", 78, 50, 52), em("📦", 24, 18, 80), em("📦", 18, 84, 84)), stage: { place: "plain", who: [{ as: "Ana", act: "point" }] } })] },
  { say: "Then Sam takes over. He walks the last part himself, past the shops, with the parcel in his cart.", add: [scene("walk", "The last mile", "Sam walks it to her", "Sam", { stage: { place: "street", signs: ["BOOKS", "BAKERY"], who: [{ as: "Sam", act: "walk", mood: "happy" }], props: ["cart"] } })] },
  { say: "Two days after one tap, the book is in her hands. The last mile was the slowest part of the whole trip.", add: [scene("home", "Two days later", "It is in her hands", "her hands", { stage: { place: "home", who: [{ as: "Mia", holds: "parcel", mood: "happy" }] } }), { type: "footer", text: "The last mile is the longest" }] },
] } as Reply;
const CAMEL: Reply = { style: "creative", title: "How camels cross the desert", subtitle: "A hump is not a water tank", cast: [{ as: "Rumi", is: "camel", feet: 4 }, { as: "Ada", is: "robot", feet: 2 }], steps: [
  { say: "This is Rumi. He can walk for more than a week without one drink of water.", add: [scene("walk", "Out in the sand", "A week without water", "A week", { stage: { place: "desert", who: [{ as: "Rumi", act: "walk" }] } })] },
  { say: "Many people think his hump is full of water. It is not. It is a store of fat, which is food for the road.", add: [scene("hump", "The big mistake", "The hump is food", "food", { stage: { place: "desert", who: [{ as: "Ada", act: "point", mood: "surprised" }, { as: "Rumi" }] } })] },
  { say: "The desert gets cold at night. Rumi lets his body cool down too, so the next day he starts fresh and sweats less.", add: [scene("night", "After dark", "He cools down at night", "cools down", { stage: { place: "desert", night: true, who: [{ as: "Rumi" }] } })] },
  { say: "And when he finds water, he drinks fast: about a hundred litres in a quarter of an hour. Then he walks on.", add: [scene("drink", "At last", "100 litres in one stop", "100 litres", { stage: { place: "desert", who: [{ as: "Rumi", act: "walk", mood: "happy" }] } }), { type: "footer", text: "Save water, carry food, drink fast" }] },
] } as Reply;
const creativeAbout = (q: string): Reply => { if (/camel/.test(q)) return CAMEL; if (/parcel|deliver/.test(q)) return PARCEL; const s = storyAbout(q); return s ? asClip(s as Reply) : pictured(SAMPLES.creative as Reply); };
const pictured = (r: Reply): Reply => ({ ...r, steps: r.steps.map((s) => ({ ...s, add: s.add.map((i) => { const o = i as Part, d = BEES[String(o.id)]?.(); if (!d) return i; const n = { ...o, pic: d }; if ((o.widget as Part | undefined)?.kind !== "number") delete (n as Part).widget; delete (n as Part).anim; return n; }) })) });
// a rehearsal board story told as scenes: the same words and drawings, one scene a card
const asClip = (r: Reply): Reply => ({ ...r, style: "creative", steps: r.steps.map((s) => ({ ...s, add: s.add.filter((i) => (i as Part).type !== "link").map((i) => (i as Part).type === "footer" ? i : { ...(i as Part), at: 0 }) })) });

export function rehearsal(question: string, creative: boolean, asked: boolean): string[] | undefined {
  if (!asked || !rehearsing()) return undefined; // asked: the Settings "Rehearse" switch is on
  const q = question.toLowerCase(), style = Object.keys(SAMPLES).find((id) => q.includes(id) && isStyle(id));
  const board = (q.includes("transformer") || q.includes("attention") ? TRANSFORMER : q.includes("instagram") ? (creative ? INSTAGRAM_CREATIVE : INSTAGRAM) : creative ? creativeAbout(q) : style ? SAMPLES[style as keyof typeof SAMPLES] : storyAbout(q) ?? SAMPLES.whiteboard) as Reply;
  const { steps, ...head } = board, [first, ...rest] = steps;
  return [JSON.stringify({ board: { ...head, style: board.style ?? style ?? "whiteboard" }, say: first.say, add: first.add }), ...rest.map((s) => JSON.stringify(s))];
}

// the chat answer (/api/answer) as rehearsal plays it: a "how does a CDN work" lesson that uses every kind of part
// It says so first: with Rehearse on (the development default) every question gets this same lesson, and it must not pass for a real answer
export const ANSWER: unknown[] = [
  { note: { tone: "tip", title: "Rehearsal sample", text: "Rehearse is on, so no AI was asked: every question gets this same sample lesson. Turn Rehearse off in Settings for a real answer." } },
  { h: "Lesson — How does a CDN work?" },
  { h: "1. Understanding the problem" },
  { p: "Imagine your web app runs on one server in the **United States**, and your users live in India, Japan and the UK." },
  { p: "Every visit downloads files from that one server:" },
  { list: ["HTML pages", "CSS styles", "JavaScript bundles", "Images, videos and fonts"] },
  { flow: { title: "Architecture without a CDN", rows: [{ nodes: [{ t: "India", icon: "🖥️" }, { t: "Japan", icon: "🖥️" }, { t: "UK", icon: "🖥️" }], via: "long-distance requests" }, { nodes: [{ t: "Origin server", s: "USA", icon: "🏢", tone: "amber" }] }] } },
  { note: { tone: "warn", title: "The problem", text: "Far-away users wait longer, and one server carries every request." } },
  { h: "2. What is a CDN?" },
  { p: "A **CDN** (Content Delivery Network) is a group of servers around the world that keep copies of your files close to your users." },
  { h: "3. An everyday analogy" },
  { table: { head: ["Real life", "CDN equivalent"], rows: [["Central warehouse", "Origin server"], ["Local warehouse", "Edge server"], ["Product", "Web resource"], ["Product in stock", "Cache HIT"], ["Product out of stock", "Cache MISS"], ["Customer", "Browser"]] } },
  { h: "4. How it works" },
  { flow: { title: "Architecture with a CDN", rows: [{ nodes: [{ t: "Browser", s: "India", icon: "🖥️" }], via: "nearest edge" }, { nodes: [{ t: "Edge server", s: "Mumbai", icon: "🗄️", tone: "green" }], via: "only on a cache miss" }, { nodes: [{ t: "Origin", s: "USA", icon: "🏢" }] }] } },
  { list: ["The browser asks for `main.js`.", "DNS sends it to the nearest edge server.", "The edge checks its cache.", "On a **miss** it fetches the file from the origin and keeps a copy.", "Every later request is a **hit**, served nearby."], ordered: true },
  { h: "5. How much faster?" },
  { bars: { title: "Without CDN vs with CDN", sub: "Round-trip time for a user in India", unit: "ms", rows: [{ label: "Without CDN", value: 250, tone: "amber" }, { label: "With CDN", value: 25, tone: "green" }], stats: [{ label: "Latency reduction", value: "90%" }, { label: "Saved per trip", value: "225 ms" }], note: "Illustrative numbers; real values depend on the network and the cache." } },
  { h: "6. Try it yourself" },
  { sim: { title: "CDN playground", intro: "The edge starts empty. Request the file a few times and watch the path change.", nodes: [{ t: "Browser", s: "India", icon: "🖥️" }, { t: "CDN", s: "Mumbai", icon: "🗄️" }, { t: "Origin", s: "USA", icon: "🏢" }], runs: [{ label: "Request main.js", path: [0, 1, 2, 1, 0], result: "Cache MISS: fetched from the USA, about 250 ms", tone: "amber" }, { label: "Request main.js again", path: [0, 1, 0], result: "Cache HIT: served from Mumbai, about 25 ms", tone: "green" }] } },
  { h: "7. Popular CDN providers" },
  { cards: [{ t: "Cloudflare", s: "CDN and web security", icon: "☁️" }, { t: "Amazon CloudFront", s: "AWS CDN", icon: "📦" }, { t: "Akamai", s: "Enterprise delivery", icon: "🌐" }, { t: "Fastly", s: "Programmable edge", icon: "⚡" }] },
  { note: { tone: "example", title: "Real example", text: "Netflix's Open Connect puts servers inside internet providers, so a show streams from a few kilometres away." } },
  { h: "8. Common mistakes" },
  { list: ["Caching private, per-user pages", "Forgetting to purge old files after a release", "Very long cache times on files that change"] },
  { quiz: { q: "A second user in India asks for the same `main.js`. Where does it come from?", options: ["The origin server in the USA", "The edge server in Mumbai", "The user's own computer"], answer: 1, why: "The edge kept a copy after the first request, so it is a cache hit." } },
  { note: { tone: "key", title: "In simple terms", text: "A CDN keeps copies of your files near your users, so pages load fast and your server does less work." } },
];
