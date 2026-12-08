// One full sample lesson per style: a free preview of every layout, and the worst cases the overlap check runs on
// (every slot filled, long words, and links that jump rows and lanes).
import type { Board, StyleId } from "./board";

export const SAMPLES = {
  whiteboard: { title: "How a web page loads", subtitle: "From typing a URL to pixels on screen", steps: [
    { say: "You type a web address into the browser.", add: [{ id: "browser", type: "box", at: 0, title: "Browser", sub: "Chrome, Safari, Firefox", icon: "globe" }] },
    { say: "DNS turns the name into an address.", add: [{ id: "dns", type: "box", at: 1, title: "DNS lookup", sub: "Name to IP address", tag: "ask / answer", anim: { kind: "belt", stages: ["name", "IP"] } }, { type: "link", from: "browser", to: "dns", label: "ask" }] },
    { say: "The server sends back the page.", add: [{ id: "server", type: "box", at: 2, title: "Web server", sub: "Sends HTML", tag: "request / page", anim: { kind: "layers", layers: ["HTML", "CSS", "JS"] } }, { type: "link", from: "dns", to: "server", label: "connect" }] },
    { say: "The browser paints it, then caches it for next time.", add: [{ id: "paint", type: "box", at: 3, title: "Render", sub: "Layout and paint", tone: "green", tag: "parse / paint", anim: { kind: "bloom", core: "page", tips: ["text", "images", "layout"] } }, { id: "cache", type: "box", at: 5, title: "Cache", sub: "Faster next visit", tone: "amber", tag: "hit / miss", anim: { kind: "gauge", label: "cache hits", value: 92, unit: "%" } }, { type: "link", from: "server", to: "paint", label: "HTML" }, { type: "link", from: "paint", to: "cache" }] },
    { say: "Remember the order.", add: [{ id: "tip", type: "note", at: 4, lines: ["Name, connect,", "download, paint"] }, { type: "footer", text: "A page load is a relay: DNS, connect, download, render." }] },
  ] },
  pipeline: { style: "pipeline", title: "How a letter travels", subtitle: "Like a relay race from pen to doorstep", labels: ["Sender path", "Delivery path"], steps: [
    { say: "Writer, post box, sorting office and truck carry the letter.", add: [{ id: "writer", type: "box", at: 0, title: "Writer", sub: "Writes the letter" }, { id: "postbox", type: "box", at: 1, title: "Post box", sub: "Holds letters" }, { id: "sorting", type: "box", at: 2, title: "Sorting office", sub: "Routes mail by postcode", tone: "amber", tag: "sort / route", anim: { kind: "belt", stages: ["sort", "route"] } }, { id: "truck", type: "box", at: 3, title: "Truck", sub: "Carries mail", tag: "load / drive", anim: { kind: "flow", nodes: ["load", "drive", "drop"] } }] },
    { say: "Then depot, postman and door.", add: [{ id: "depot", type: "box", at: 4, title: "Depot", sub: "Regional mail hub" }, { id: "postman", type: "box", at: 5, title: "Postman", sub: "Delivers locally", tone: "green" }, { id: "door", type: "box", at: 6, title: "Door", sub: "Letter received" }, { type: "link", from: "truck", to: "depot", label: "ship" }] },
    { say: "Strengths and limits.", add: [{ id: "good", type: "list", at: 8, title: "Strengths", points: ["Cheap for everyone", "Tracked parcels"], mark: "check" }, { id: "bad", type: "list", at: 9, title: "Limits", points: ["Slow over distance", "Weather delays"], mark: "cross" }, { type: "footer", text: "Every hand-off is a stage in the pipeline." }] },
  ] },
  spotlight: { style: "spotlight", title: "Ocean facts", subtitle: "One big idea at a time", steps: [
    { say: "The ocean covers most of Earth.", add: [{ id: "a", type: "stat", at: 0, value: "71%", label: "of Earth is ocean", tone: "blue" }] },
    { say: "The deepest point is very deep.", add: [{ id: "b", type: "stat", at: 0, value: "11 km", label: "Mariana Trench depth", tone: "amber" }] },
    { say: "It makes much of our oxygen.", add: [{ id: "c", type: "box", at: 0, title: "Oxygen", sub: "Tiny ocean plants make about half of it", icon: "cloud" }] },
  ] },
  mindmap: { style: "mindmap", title: "Types of machine learning", subtitle: "One idea, five branches", steps: [
    { say: "Machine learning sits in the middle.", add: [{ id: "ml", type: "box", at: 0, title: "Machine learning", sub: "Learning from data" }] },
    { say: "Five ways it learns.", add: [{ id: "sup", type: "box", at: 1, title: "Supervised", sub: "Learns from labels", tag: "data / label", anim: { kind: "belt", stages: ["label", "learn"] } }, { id: "uns", type: "box", at: 2, title: "Unsupervised", sub: "Finds groups", icon: "search" }, { id: "rl", type: "box", at: 3, title: "Reinforcement", sub: "Learns by reward", tag: "try / reward", anim: { kind: "gauge", label: "reward", value: 78, unit: "" } }, { id: "semi", type: "box", at: 4, title: "Semi-supervised", sub: "A few labels", icon: "document" }] },
    { say: "And self-supervised.", add: [{ id: "self", type: "box", at: 5, title: "Self-supervised", sub: "Makes its own labels", tag: "mask / guess", anim: { kind: "bloom", core: "text", tips: ["mask", "guess", "learn"] } }, { type: "link", from: "sup", to: "semi", label: "mixes" }] },
  ] },
  toolbox: { style: "toolbox", title: "Diagram tools", subtitle: "Pick the right one for the job", steps: [
    { say: "Four tools.", add: [{ id: "a", type: "box", at: 0, title: "Excalidraw", sub: "Hand-drawn whiteboard", tag: "quick sketches", icon: "document" }, { id: "b", type: "box", at: 1, title: "Mermaid", sub: "Diagrams from text", tag: "docs in git", anim: { kind: "flow", nodes: ["text", "render", "diagram"] } }, { id: "c", type: "box", at: 2, title: "Figma", sub: "Design and prototypes", tag: "polished visuals", anim: { kind: "carousel", cards: ["frame", "flow", "proto"] } }, { id: "d", type: "box", at: 3, title: "draw.io", sub: "Free flowcharts", tag: "big system maps", icon: "chart" }] },
  ] },
  versus: { style: "versus", title: "SQL versus NoSQL", subtitle: "Two ways to store data", labels: ["SQL", "NoSQL"], steps: [
    { say: "SQL is tables.", add: [{ id: "s1", type: "box", at: 0, title: "Tables", sub: "Rows and columns", tag: "rows / keys", anim: { kind: "layers", layers: ["rows", "columns", "keys"] } }, { id: "s2", type: "box", at: 1, title: "Joins", sub: "Combine tables", tag: "link / merge", anim: { kind: "orbit", core: "join", sats: ["users", "orders", "items"] } }, { id: "s3", type: "box", at: 2, title: "Strict schema", sub: "Safe, consistent data", tag: "check / allow", anim: { kind: "gate", label: "schema", from: "in", to: "ok" } }] },
    { say: "NoSQL is documents.", add: [{ id: "n1", type: "box", at: 3, title: "Documents", sub: "Flexible JSON", tag: "store / fetch", anim: { kind: "carousel", cards: ["user", "post", "like"] } }, { id: "n2", type: "box", at: 4, title: "Scale out", sub: "Many machines", tag: "add / share", anim: { kind: "bloom", core: "app", tips: ["node 1", "node 2", "node 3"] } }, { id: "n3", type: "box", at: 5, title: "Loose schema", sub: "Fast to change", tag: "ship / adapt", anim: { kind: "balance", left: "strict", right: "loose", lean: 1 } }, { type: "link", from: "s1", to: "n1", label: "vs" }, { type: "footer", text: "Need joins and safety: SQL. Need scale and change: NoSQL." }] },
  ] },
  concepts: { style: "concepts", title: "AI Engineering in 9 concepts", accent: "9 concepts", subtitle: "The model is one part. The work is everything around it.", labels: ["Knowledge · what the model can draw on", "Action · what the model can do", "Reliability · whether you can trust it"], steps: [
    { say: "First, what the model knows.", add: [
      { id: "ctx", type: "box", at: 0, title: "Context engineering", sub: "what the model sees", tag: "pick / order", anim: { kind: "stack", box: "context window", chips: ["instructions", "history", "docs", "tool result"] } },
      { id: "emb", type: "box", at: 1, title: "Embeddings", sub: "meaning as numbers", tag: "vector / distance", anim: { kind: "cluster", groups: ["cat · dog", "car · bus", "pizza · taco"], probe: "puppy", near: 0 } },
      { id: "rag", type: "box", at: 2, title: "RAG", sub: "look it up, then answer", tag: "retrieve / inject", anim: { kind: "retrieve", to: "prompt", out: "answer" } }] },
    { say: "Then, what it can do.", add: [
      { id: "tool", type: "box", at: 3, title: "Tool calling", sub: "model asks, your code runs", tag: "request / result", anim: { kind: "call", from: "model", to: "your code", ask: "weather('Oslo')", done: "checked" } },
      { id: "mcp", type: "box", at: 4, title: "MCP", sub: "plug a tool in once", tag: "one protocol", anim: { kind: "hub", hub: "MCP", left: ["db", "files", "git"], right: ["IDE", "chat", "agent"] } },
      { id: "agent", type: "box", at: 5, title: "Agents", sub: "loop until done", tag: "think / act / check", anim: { kind: "loop", nodes: ["think", "act", "check"] } }] },
    { say: "Last, whether you can trust it.", add: [
      { id: "guard", type: "box", at: 6, title: "Guardrails", sub: "check what goes in and out", tag: "input / output", anim: { kind: "gate", label: "check", from: "in", to: "out" } },
      { id: "evals", type: "box", at: 7, title: "Evals", sub: "test every change", tag: "test / score", anim: { kind: "grid", tag: "prompt v13", total: 32, pass: 30, note: "2 regressions caught before ship" } },
      { id: "obs", type: "box", at: 8, title: "Observability", sub: "see every step", tag: "trace / cost", anim: { kind: "trace", rows: [{ label: "retrieve", ms: 410 }, { label: "model", ms: 860 }, { label: "tool call", ms: 240 }, { label: "model", ms: 330 }], total: "1.84s · $0.012" } }] },
    { say: "Knowledge, action and reliability.", add: [{ type: "footer", text: "knowledge · action · reliability" }] },
  ] },
} as unknown as Record<StyleId, Board>; // codereel and creative are added below

// Code Reel: one scene per widget (also used by check-board)
export const REEL_SCENES: Record<string, unknown>[] = [
  { kicker: "This GitHub repo has", head: "100+ AI projects", green: "AI projects", widget: { kind: "number", value: "100+", label: "AI projects" } },
  { kicker: "It's called", head: "awesome-llm-apps", widget: { kind: "number", value: "90,785", label: "GitHub stars", star: true } },
  { kicker: "One of my favorites", head: "AI Legal Agent Team", green: "Agent Team", widget: { kind: "tree", lines: ["advanced_ai_agents/", "multi_agent_apps/", "agent_teams/", "ai_legal_agent_team/"] } },
  { kicker: "How it works", head: "Agents split the work", green: "split", widget: { kind: "agents", rows: [{ name: "Legal Researcher", status: "researching cases", state: "done" }, { name: "Contract Analyst", status: "analyzing clauses", state: "working" }, { name: "Legal Strategist", status: "waiting", state: "waiting" }], note: "3 risks found" } },
  { kicker: "You can learn", head: "Multi-agent systems", green: "Multi-agent systems", widget: { kind: "flow", steps: [["Task"], ["Orchestrator: splits the work"], ["Researcher: agent", "Analyst: agent", "Strategist: agent"], ["Final report"]], hi: 1 } },
  { head: "Add evals.", green: "evals.", widget: { kind: "progress", title: "eval suite", rows: [{ label: "accuracy", pct: 94 }, { label: "faithfulness", pct: 91 }, { label: "latency < 2s", pct: 88 }] } },
  { head: "Run it locally", green: "locally", widget: { kind: "terminal", lines: ["cd advanced_ai_agents", "pip install -r requirements.txt", "streamlit run app.py"] } },
  { head: "Deploy your own.", green: "Deploy", widget: { kind: "live", url: "your-legal-agent.app" } },
  { kicker: "Want the link?", head: 'Comment "Repo"', green: '"Repo"', widget: { kind: "link", title: "Shubhamsaboo / awesome-llm-apps", sub: "★ 143k+ · Apache-2.0", cta: "DM: here's the link →" } },
  { head: "What you get", green: "get", widget: { kind: "words", words: ["Multi-agent systems", "RAG", "Vector databases"] } },
  { head: "Before you ship", green: "ship", widget: { kind: "checklist", title: "launch", rows: [{ text: "tests pass", done: true }, { text: "env vars set", done: true }, { text: "logs on", done: false }] } },
  { head: "Customize it.", green: "Customize", widget: { kind: "code", title: "config.py", lang: "py", lines: ["# pick your model", "model = 'gpt-4o'", "temperature = 0.2"] } },
];
SAMPLES.codereel = { style: "codereel", title: "awesome-llm-apps", subtitle: "A repo tour", steps: [
  ...REEL_SCENES.map((s, i) => ({ say: `Scene ${i + 1}: ${String(s.head)}.`, add: [{ id: `s${i}`, type: "scene", at: 0, ...s }] })),
  { say: "Start with one project.", add: [{ type: "footer", text: "Pick one project, run it, then make it yours." }] }] } as Board;

// the widget pack (creative mode): one card per motion-graphics recipe, so check-anim and a browser run see them all
export const MOTION: Board = { style: "concepts", title: "Make a short video in 9 steps", accent: "9 steps", subtitle: "Plan it, make the parts, ship it.", labels: ["Plan · what you will make", "Make · build the pieces", "Ship · get it seen"], steps: [
  { say: "First, plan it.", add: [
    { id: "ask", type: "box", at: 0, title: "Prompt", sub: "ask for a storyboard", tag: "ask / reply", anim: { kind: "prompt", text: "30s video about bees", reply: "Here is a 5 scene storyboard with a voice-over." } },
    { id: "scenes", type: "box", at: 1, title: "Scenes", sub: "one idea per shot", tag: "hook / payoff", anim: { kind: "carousel", cards: ["hook", "problem", "demo", "result", "follow"] } },
    { id: "look", type: "box", at: 2, title: "Style", sub: "pick one look", tag: "compare / pick", anim: { kind: "focus", items: ["flat", "3D", "sketch", "neon", "paper", "retro"], pick: 1 } }] },
  { say: "Then make the parts.", add: [
    { id: "model", type: "box", at: 3, title: "3D model", sub: "the hero object", tag: "shape / turn", anim: { kind: "cube", label: "bee model" } },
    { id: "voice", type: "box", at: 4, title: "Voice-over", sub: "say it out loud", tag: "record / trim", anim: { kind: "wave", label: "voice.wav" } },
    { id: "time", type: "box", at: 5, title: "Keyframes", sub: "when things move", tag: "time / ease", anim: { kind: "keys", tracks: ["move", "scale", "fade"] } }] },
  { say: "Last, ship it.", add: [
    { id: "render", type: "box", at: 6, title: "Render", sub: "frames to a file", tag: "encode / check", anim: { kind: "progress", label: "bees.mp4", steps: ["frames", "audio", "encode", "upload"] } },
    { id: "cdn", type: "box", at: 7, title: "Delivery", sub: "server to phone", tag: "stream / cache", anim: { kind: "flow", nodes: ["upload", "CDN", "phone"] } },
    { id: "views", type: "box", at: 8, title: "Views", sub: "watch it grow", tag: "track / learn", anim: { kind: "graph", label: "views, week 1", values: [120, 340, 900, 2400, 5100, 8800], unit: "" } }] },
  { say: "Plan, make, ship.", add: [{ type: "footer", text: "plan · make · ship" }] },
] };

// Creative mode: a storyboard of scenes on two alternating stages (one dark), each with a moving widget
SAMPLES.creative = { style: "creative", title: "Why bees matter", subtitle: "Tiny workers behind a third of our food", steps: [
  { say: "One bee colony can visit two million flowers in a single day.", add: [{ id: "hook", type: "scene", at: 0, kicker: "Did you know", head: "Millions of flowers a day", green: "Millions", bg: "lilac", widget: { kind: "number", value: "2,000,000", label: "flowers per colony" } }] },
  { say: "Pollen rides from flower to flower on their fuzzy bodies.", add: [{ id: "carry", type: "scene", at: 0, kicker: "How it works", head: "Bees carry pollen", green: "pollen", bg: "navy", anim: { kind: "flow", nodes: ["flower", "bee", "flower"] } }] },
  { say: "That is why so many crops depend on them.", add: [{ id: "crops", type: "scene", at: 0, kicker: "Why it matters", head: "A third of our food", green: "third", bg: "lilac", anim: { kind: "bars", bars: [{ label: "apples", value: 90 }, { label: "almonds", value: 100 }, { label: "coffee", value: 40 }], unit: "%" } }] },
  { say: "But wild bee numbers have been falling for years.", add: [{ id: "drop", type: "scene", at: 0, kicker: "The problem", head: "Numbers keep falling", green: "falling", bg: "navy", anim: { kind: "graph", label: "wild bees", values: [100, 92, 85, 74, 66, 58], unit: "%" } }] },
  { say: "Planting flowers and skipping pesticides helps them come back.", add: [{ id: "help", type: "scene", at: 0, kicker: "What you can do", head: "Plant a bee garden", green: "bee garden", bg: "lilac", anim: { kind: "progress", label: "your garden", steps: ["flowers", "no spray", "water"] } }] },
  { say: "Protect the bees, protect your plate.", add: [{ type: "footer", text: "Protect the bees, protect your plate." }] },
] };

// a before / after lesson (the Versus style, once Deep Dive): used by the film check
export const BEFORE_AFTER: Board = { style: "versus", title: "Why RAG works", subtitle: "Retrieval makes answers grounded", labels: ["Without retrieval", "With retrieval"], steps: [
    { say: "Without retrieval the model guesses.", add: [{ id: "q1", type: "box", at: 0, title: "Question", sub: "What is our refund policy?" }, { id: "g", type: "box", at: 1, title: "Guess", sub: "Plausible but wrong", tone: "red" }] },
    { say: "With retrieval it reads first.", add: [{ id: "docs", type: "box", at: 2, title: "Search docs", sub: "Top matching passages" }, { id: "ans", type: "box", at: 3, title: "Answer", sub: "Quotes the policy", tone: "green" }, { type: "link", from: "q1", to: "docs", label: "same question" }] },
    { say: "Three key points.", add: [{ id: "pts", type: "list", at: 4, points: ["Fresh facts without retraining", "Answers can cite sources", "Bad search means bad answers"], mark: "roman" }] },
  ] };
