// Rehearsal stories for the board designer (V3.04): words, pictures and links only. No colour, layout or design is written
// here, so what makes the boards differ is the designer (canvas-core designer.ts).
type Item = Record<string, unknown>;
const b = (id: string, at: number, title: string, sub: string, x: object = {}) => ({ id, type: "box", at, title, sub, ...x });
const l = (from: string, to: string, label?: string) => ({ type: "link", from, to, ...(label && { label }) });
const S = (title: string, subtitle: string, footer: string, items: Item[], labels?: string[]) => ({ style: "whiteboard", title, subtitle, ...(labels && { labels }),
  steps: [...items.filter((i) => i.type !== "link").map((i, k) => ({ say: i.type === "stat" ? `${i.value} ${i.label}.` : i.type === "list" ? `${i.title}: ${(i.points as string[]).join(", ")}.` : `${i.title}. ${i.sub}.`, add: [i, ...items.filter((q) => q.type === "link" && [q.from, q.to].includes(i.id) && items.filter((z) => z.type !== "link").findIndex((z) => z.id === (q.from === i.id ? q.to : q.from)) < k)] })), { say: footer, add: [{ type: "footer", text: footer }] }] });
const a = (kind: string, x: object) => ({ anim: { kind, ...x } });
const pic = (...parts: object[]) => ({ pic: parts });
const c = (x: number, y: number, r: number, fill: string) => ({ s: "circle", x, y, r, fill, color: fill }), p = (fill: string, ...pts: number[][]) => ({ s: "poly", pts, fill, color: fill }), q = (x: number, y: number, w: number, h: number, fill: string, r = 0) => ({ s: "rect", x, y, w, h, r, fill, color: fill });
const STORIES: Record<string, ReturnType<typeof S>> = {
  volcano: S("Inside a volcano", "A shaken bottle of fizz, made of rock", "Gas turns slow melted rock into an explosion.", [
    b("magma", 0, "Magma chamber", "Melted rock collects deep below", pic({ s: "ellipse", x: 50, y: 62, rx: 44, ry: 28, fill: "#e4572e", color: "#e4572e" }, { s: "ellipse", x: 50, y: 66, rx: 28, ry: 15, fill: "#ffb238", color: "#ffb238" }, c(36, 24, 6, "#e4572e"), c(60, 18, 8, "#e4572e"))),
    b("gas", 1, "Gas builds up", "Bubbles push harder and harder", a("gauge", { label: "pressure", value: 88, unit: "%" })),
    b("vent", 2, "The vent opens", "Rock cracks at the weakest point", pic(p("#6b4a3a", [5, 95], [38, 20], [62, 20], [95, 95]), p("#e4572e", [45, 20], [55, 20], [60, 95], [40, 95]))),
    b("erupt", 3, "Eruption", "Lava, ash and steam burst out", pic(p("#6b4a3a", [5, 95], [38, 48], [62, 48], [95, 95]), p("#e4572e", [40, 48], [60, 48], [78, 8], [50, 22], [24, 6]), c(20, 18, 7, "#ffb238"), c(82, 24, 6, "#ffb238"))),
    b("land", 4, "New land", "Lava cools into fresh ground", pic(q(2, 66, 96, 30, "#5a7d4f", 6), p("#77a266", [20, 66], [46, 28], [74, 66]), c(80, 22, 11, "#ffb238"))),
    l("magma", "gas"), l("gas", "vent"), l("vent", "erupt"), l("erupt", "land")]),
  water: S("Water never stops moving", "The same drop, on an endless trip", "Every glass of water has been rain before.", [
    b("sea", 0, "Ocean", "Most of Earth's water waits here", pic(q(4, 48, 92, 46, "#2a7fc1", 6), { s: "ellipse", x: 30, y: 48, rx: 22, ry: 8, fill: "#7cc4ee", color: "#7cc4ee" }, { s: "ellipse", x: 70, y: 52, rx: 20, ry: 7, fill: "#7cc4ee", color: "#7cc4ee" })),
    b("sun", 1, "Evaporation", "The sun lifts it as vapour", pic(c(50, 40, 24, "#ffb238"), p("#ffb238", [46, 12], [54, 12], [50, 0]), p("#ffb238", [80, 36], [80, 45], [94, 40]), p("#ffb238", [20, 36], [20, 45], [6, 40]), q(12, 84, 76, 10, "#2a7fc1", 5))),
    b("cloud", 2, "Clouds", "Vapour cools into tiny drops", { icon: "cloud" }),
    b("rain", 3, "Rain and snow", "Heavy drops fall back down", pic({ s: "ellipse", x: 50, y: 30, rx: 38, ry: 20, fill: "#93a6bd", color: "#93a6bd" }, q(28, 58, 5, 20, "#2a7fc1", 2), q(48, 66, 5, 22, "#2a7fc1", 2), q(68, 58, 5, 20, "#2a7fc1", 2))),
    b("river", 4, "Rivers", "Gravity leads it to the sea", a("flow", { nodes: ["hill", "stream", "river", "sea"] })),
    l("sea", "sun"), l("sun", "cloud"), l("cloud", "rain"), l("rain", "river"), l("river", "sea")]),
  tea: S("Coffee or tea?", "Two cups, two very different mornings", "Pick coffee for speed, tea for a gentle, longer lift.", [
    b("c1", 0, "Fast kick", "Peaks in about 45 minutes", { tone: "amber", ...a("graph", { label: "energy", values: [5, 60, 95, 60, 25], unit: "" }) }),
    b("c2", 1, "More caffeine", "About 95 mg in a cup", { tone: "amber", ...a("gauge", { label: "caffeine", value: 95, unit: "mg" }) }),
    b("c3", 2, "Bold and roasted", "Heat makes the deep flavour", { tone: "amber", ...pic(q(22, 40, 48, 44, "#6b3f23", 8), q(68, 50, 16, 20, "#6b3f23", 8), q(28, 44, 36, 8, "#c68b59", 4), q(36, 14, 5, 18, "#b9a99a", 2), q(50, 10, 5, 22, "#b9a99a", 2)) }),
    b("t1", 3, "Slow and steady", "L-theanine smooths the lift", { tone: "green", ...a("graph", { label: "energy", values: [10, 35, 45, 48, 40], unit: "" }) }),
    b("t2", 4, "Less caffeine", "About 45 mg in a cup", { tone: "green", ...a("gauge", { label: "caffeine", value: 45, unit: "mg" }) }),
    b("t3", 5, "Light and leafy", "Green, black, white, oolong", { tone: "green", ...pic({ s: "ellipse", x: 50, y: 50, rx: 40, ry: 20, rot: -35, fill: "#4f8f46", color: "#4f8f46" }, { s: "line", pts: [[18, 74], [82, 27]], color: "#dcefcf" }) })], ["Coffee", "Tea"]),
  kafka: S("Why Kafka keeps every event", "A post office that never throws a copy away", "Storage and reading are independent, so nobody loses data.", [
    b("app", 0, "Order service", "Writes one event per order", a("belt", { stages: ["order", "event"] })),
    b("log", 1, "Kafka log", "Keeps events in order, for days", a("layers", { layers: ["event 3", "event 2", "event 1"] })),
    b("mail", 2, "Email service", "Reads at its own speed", { icon: "mail" }),
    b("stats", 3, "Analytics", "Replays the whole history", a("bars", { bars: [{ label: "Mon", value: 40 }, { label: "Tue", value: 65 }, { label: "Wed", value: 90 }], unit: "" })),
    b("back", 4, "Offline reader", "Comes back and catches up", a("progress", { label: "catch up", steps: ["0", "120", "240"] })),
    l("app", "log", "publish"), l("log", "mail", "poll"), l("log", "stats", "replay"), l("log", "back")]),
  moon: S("Eight days to the Moon", "Apollo 11, told in six moments", "Four days out, one walk, and a safe splash home.", [
    b("m1", 0, "16 July: launch", "Saturn V leaves Florida", { icon: "rocket" }), b("m2", 1, "19 July: orbit", "The crew circles the Moon", a("orbit", { core: "Moon", sats: ["Eagle", "CSM", "Earth"] })),
    b("m3", 2, "20 July: landing", "Eagle lands with little fuel left", a("gauge", { label: "fuel left", value: 4, unit: "%" })), { id: "m4", type: "stat", at: 3, value: "21.5 kg", label: "of Moon rock brought home" },
    b("m5", 4, "21 July: lift-off", "Eagle climbs back to the ship", a("graph", { label: "height", values: [0, 10, 35, 70, 100], unit: "km" })), b("m6", 5, "24 July: splashdown", "Home in the Pacific Ocean", { icon: "globe" }),
    l("m1", "m2"), l("m2", "m3"), l("m3", "m4"), l("m4", "m5"), l("m5", "m6")]),
  sleep: S("What sleep does for you", "The night shift that repairs the day", "Sleep is when your body and mind do their upkeep.", [
    b("s1", 0, "Sorts memories", "Keeps what matters, drops the rest", a("focus", { items: ["faces", "words", "noise", "skills"], pick: 1 })), b("s2", 1, "Cleans the brain", "Fluid washes waste away", a("wave", { label: "slow waves" })),
    b("s3", 2, "Repairs muscle", "Growth hormone peaks at night", { icon: "shield" }), { id: "s4", type: "stat", at: 3, value: "7-9 h", label: "is what most adults need" },
    { id: "s5", type: "list", at: 4, title: "Sleep better", points: ["Same bedtime daily", "Dark, cool room", "No screens late"], mark: "check" }]),
};

const ASKED: [RegExp, string][] = [[/\bvolcano/, "volcano"], [/\bwater\b/, "water"], [/\b(coffee|tea)\b/, "tea"], [/\bkafka\b/, "kafka"], [/\bmoon\b/, "moon"], [/\bsleep/, "sleep"]];
export const storyAbout = (question: string) => { const hit = ASKED.find(([re]) => re.test(question)); return hit && STORIES[hit[1]]; };
