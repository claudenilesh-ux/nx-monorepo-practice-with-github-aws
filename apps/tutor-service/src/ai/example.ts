// AC.05 R4: an example for code that came without one, picked from how the code uses each value. No AI: the picks below
// are tried in the closed runner, and the first that gives a useful answer is shown.
import type { AnyNode, Program } from "acorn";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import type { ExampleArg } from "../../../../libs/canvas-core/src";

type Bag = Record<string, unknown>;
type Fn = { of: string; params: AnyNode[]; body: AnyNode };
const each = (n: unknown, see: (n: AnyNode) => void): void => {
  if (Array.isArray(n)) return n.forEach((x) => each(x, see));
  if (!n || typeof n !== "object") return;
  if (typeof (n as Bag).type === "string") see(n as AnyNode);
  for (const [k, v] of Object.entries(n)) if (k !== "loc" && v && typeof v === "object") each(v, see);
};
const id = (n: AnyNode | null | undefined) => (n?.type === "Identifier" ? n.name : "");

/** The function to run: the last one that no other function of the code calls. A class gives its only such method. */
function entry(tree: Program): Fn | undefined {
  const all: (Fn & { name: string })[] = [], take = (name: string, of: string, f: AnyNode) => { const g = f as unknown as { params: AnyNode[]; body: AnyNode }; all.push({ name, of, params: g.params, body: g.body }); };
  for (const raw of tree.body) {
    const n = (raw.type === "ExportNamedDeclaration" || raw.type === "ExportDefaultDeclaration") && raw.declaration ? (raw.declaration as AnyNode) : raw;
    if (n.type === "FunctionDeclaration" && n.id) take(n.id.name, n.id.name, n);
    if (n.type === "VariableDeclaration") for (const d of n.declarations) if (d.init && /Function/.test(d.init.type) && id(d.id)) take(id(d.id), id(d.id), d.init);
    if (n.type === "ClassDeclaration" && n.id && !n.body.body.some((m) => m.type === "PropertyDefinition" || (m.type === "MethodDefinition" && m.kind === "constructor"))) for (const m of n.body.body) if (m.type === "MethodDefinition" && !m.static && id(m.key)) take(id(m.key), `new ${n.id.name}().${id(m.key)}`, m.value);
  }
  const makes = (f: Fn) => { let self = false; each(f.body, (x) => { if (x.type === "ThisExpression" && !f.of.startsWith("new ")) self = true; }); return self; }; // ListNode and other functions used with new
  const free = all.filter((f) => !makes(f) && !all.some((g) => { if (g === f) return false; let hit = false; each(g.body, (x) => { if (x.type === "CallExpression" && (id(x.callee) === f.name || (x.callee.type === "MemberExpression" && x.callee.object.type === "ThisExpression" && id(x.callee.property) === f.name))) hit = true; }); return hit; }));
  return free.at(-1) ?? all.filter((f) => !makes(f)).at(-1);
}

const TREES = ["[4, 2, 6, 1, 3, 5, 7]", "[3, 9, 20, null, null, 15, 7]", "[1, 2, 2, 3, 4, 4, 3]"];
/** Three tries for each value the function takes; undefined when a value cannot be guessed, such as a function. */
export function examples(tree: Program, code: string): { of: string; tries: ExampleArg[][] } | undefined {
  const f = entry(tree); if (!f || f.params.length > 4) return undefined;
  const all = `${f.of} ${code}`, has = (r: RegExp) => r.test(all), lists: string[] = [];
  const picks: { name: string; is: ExampleArg["is"]; tries: string[] }[] = [];
  for (const p of f.params) {
    if (p.type === "AssignmentPattern" || p.type === "RestElement") break; // it has its own value
    const name = id(p); if (!name) return undefined;
    const same = new Set([name]), said = new Set<string>(), inner = new Set<string>(); let boxes = false, table = false, pairs = false, walked = false, sum = false, runs = false, asText = false;
    for (let k = 0; k < 2; k++) each(f.body, (n) => { if (n.type === "VariableDeclarator" && same.has(id(n.init)) && id(n.id)) same.add(id(n.id)); if (n.type === "AssignmentExpression" && n.operator === "=" && same.has(id(n.right as AnyNode)) && id(n.left as AnyNode)) same.add(id(n.left as AnyNode)); }); // let curr = head
    each(f.body, (n) => {
      if (n.type === "MemberExpression" && same.has(id(n.object as AnyNode))) { if (n.computed) boxes = true; else said.add(id(n.property as AnyNode)); }
      if (n.type === "MemberExpression" && n.object.type === "MemberExpression" && n.object.computed && same.has(id(n.object.object as AnyNode))) { if (n.computed) table = true; else inner.add(id(n.property as AnyNode)); }
      if (n.type === "ForOfStatement" && same.has(id(n.right))) { walked = true; const left = n.left.type === "VariableDeclaration" ? n.left.declarations[0].id : n.left; if (left.type === "ArrayPattern") pairs = true; const x = id(left); if (x) each(n.body, (m) => { if (m.type === "MemberExpression" && m.computed && id(m.object as AnyNode) === x) table = true; if (m.type === "MemberExpression" && !m.computed && id(m.object as AnyNode) === x) inner.add(id(m.property as AnyNode)); if (m.type === "ForOfStatement" && id(m.right) === x) table = true; }); }
      if (n.type === "SpreadElement" && same.has(id(n.argument))) walked = true;
      if (n.type === "NewExpression" && n.arguments.some((a) => same.has(id(a)))) walked = walked || ["Set", "Map"].includes(id(n.callee));
      if (n.type === "BinaryExpression" && (same.has(id(n.left as AnyNode)) || same.has(id(n.right))) && !/^[!=]==?$/.test(n.operator)) sum = true;
      if (n.type === "CallExpression" && same.has(id(n.callee as AnyNode))) runs = true;
    });
    for (const s of ["split", "charAt", "charCodeAt", "toLowerCase", "toUpperCase", "substring", "trim", "startsWith", "codePointAt"]) if (said.has(s)) asText = true;
    if (runs) return undefined;
    const add = (is: ExampleArg["is"], ...tries: string[]) => picks.push({ name, is, tries });
    if (said.has("children") || said.has("neighbors") || said.has("random")) return undefined;
    if (said.has("left") || said.has("right") || /^(?:root|tree)$/i.test(name) && !boxes) { const again = picks.some((x) => x.is === "tree"); add("tree", ...(again ? [TREES[0], "[2, 1, 3]", TREES[2]] : TREES)); continue; }
    if (said.has("next") || /^(?:head|list\d|l\d)$/i.test(name) && !boxes && !walked && !said.has("length")) { const again = picks.some((x) => x.is === "list"); add("list", ...(again ? ["[1, 3, 5]", "[5, 6, 4]", "[2, 6]"] : has(/palindrom/i) ? ["[1, 2, 2, 1]", "[1, 2, 3]", "[1]"] : has(/duplicate/i) ? ["[1, 1, 2, 3, 3]", "[1, 2]", "[1]"] : has(/merge|list2|l2/i) ? ["[1, 2, 4]", "[2, 4, 3]", "[1]"] : ["[1, 2, 3, 4, 5]", "[1, 2]", "[4, 2, 1, 3]"])); continue; }
    const wide = table || pairs || inner.size > 0;
    if (/graph|adj/i.test(name)) { const start = f.params.length > 1; add("value", ...(start && !/^\s*(?:for|while)\b/.test("") && has(/["']\w["']|\bstart|source|src/) ? ["{ A: ['B', 'C'], B: ['D'], C: ['D', 'E'], D: ['F'], E: ['F'], F: [] }", "[[1, 2], [3], [3], []]"] : ["[[1, 2], [3], [3], []]", "{ A: ['B', 'C'], B: ['D'], C: ['D'], D: [] }"])); lists.push("graph"); continue; }
    if (wide && /interval|meeting|range|booking/i.test(name)) { add("value", "[[1, 3], [2, 6], [8, 10], [15, 18]]", "[[0, 30], [5, 10], [15, 20]]"); continue; }
    if (wide && /edge|prereq|pairs|connection|trust|dislike/i.test(name)) { add("value", "[[0, 1], [0, 2], [1, 3], [2, 3]]", "[[0, 1], [1, 2]]"); lists.push("graph"); continue; }
    if (wide && /point/i.test(name)) { add("value", "[[1, 3], [-2, 2], [5, 1]]", "[[1, 1], [2, 2]]"); continue; }
    if (wide && !asText && !inner.has("split") && !inner.has("sort") && !/^(?:words?|strs?|strings|names)$/i.test(name)) {
      const text = /=== ?["'](\w)["']/.exec(code), ones = has(/island|area|rotten|orange|flood|maze|visited|obstacle|dfs|bfs/i);
      add("value", ...(text && /[01]/.test(text[1]) ? ['[["1", "1", "0"], ["0", "1", "0"], ["0", "0", "1"]]'] : has(/board|exist/i) && !ones ? ['[["A", "B", "C"], ["S", "F", "C"], ["A", "D", "E"]]'] : ones && !has(/sorted|spiral|rotate/i) ? ["[[1, 1, 0], [0, 1, 0], [0, 0, 1]]"] : []), /triangle/i.test(name) ? "[[2], [3, 4], [6, 5, 7]]" : "[[1, 2, 3], [4, 5, 6], [7, 8, 9]]"); continue;
    }
    const array = ["push", "map", "filter", "forEach", "reduce", "sort", "shift", "unshift", "splice", "fill", "every", "some", "reverse", "join", "flat"].some((m) => said.has(m)) || /^(?:nums?\d?|arr\w*|array|a|numbers|prices?|heights?|coins|weights|values|temperatures|list|cost|gas|piles|stones|candidates)$/i.test(name) && !sum && (boxes || walked || said.size > 0);
    if (/^(?:words|strs|strings|names)$/i.test(name) || inner.has("split")) { add("value", has(/prefix/i) ? '["flower", "flow", "flight"]' : '["eat", "tea", "tan", "ate"]', '["cat", "dog", "act"]'); continue; }
    if (asText || (!array && (boxes || walked || said.has("length") || said.size > 0) && !/num|arr|price|height/i.test(name))) {
      const second = picks.some((x) => /^"/.test(x.tries[0]));
      add("value", ...(has(/["'][([{]["']/) ? ['"([]{})"', '"(]"'] : second ? (has(/anagram|sort|count/i) ? ['"silent"', '"act"'] : has(/subsequence/i) ? ['"ahbgdc"', '"ace"'] : ['"ace"', '"abc"']) : has(/anagram/i) ? ['"listen"', '"cat"'] : has(/subsequence/i) && f.params.length > 1 && !has(/common|lcs|longest/i) ? ['"abc"', '"ace"'] : has(/palindrom/i) ? ['"racecar"', '"babad"'] : has(/roman/i) ? ['"XIV"'] : f.params.length > 1 ? ['"abcde"', '"abc"'] : ['"abcabcbb"', '"banana"', '"hello world"'])); continue;
    }
    if (array) {
      const again = lists.includes("array"); lists.push("array");
      const sorted = has(/binary|sorted|\bmid\b/i) && f.params.length > 1 && !said.has("sort");
      add("value", ...(again ? ["[2, 5, 6]", "[2, 2]"] : /price/i.test(name) ? ["[7, 1, 5, 3, 6, 4]"] : /height/i.test(name) ? ["[1, 8, 6, 2, 5, 4]"] : /coin/i.test(name) ? ["[1, 2, 5]"] : /temperature/i.test(name) ? ["[73, 74, 75, 71, 69, 72]"] : sorted ? ["[1, 3, 5, 7, 9, 11]"] : has(/consecutive/i) ? ["[100, 4, 200, 1, 3, 2]"] : has(/duplicate|unique|single|majority|frequen/i) ? (said.has("sort") || has(/sorted|slow|fast|\[\w+ ?[-+] ?1\]/i) ? /* neighbours are compared: the code expects a sorted list */ ["[1, 1, 2, 3, 3]"] : ["[2, 2, 1, 2, 3]"]) : has(/zero/i) ? ["[0, 1, 0, 3, 12]"] : has(/colors|sort012/i) ? ["[2, 0, 2, 1, 1, 0]"] : has(/subarray|kadane|maxSub/i) && f.params.length === 1 ? ["[-2, 1, -3, 4, -1, 2, 1]"] : []), "[4, 2, 7, 1, 5, 3]", "[1, 2, 3, 4]", "[3, 1, 2]"); continue;
    }
    // a single value
    const sortedBefore = picks[0]?.tries[0] === "[1, 3, 5, 7, 9, 11]", nodes = picks[0]?.is;
    add("value", ...(/^(?:start|source|src|begin)$/i.test(name) && lists.includes("graph") ? (picks[0].tries[0].startsWith("{") ? ["'A'", "0"] : ["0", "'A'"]) : /^(?:end|dest\w*|goal)$/i.test(name) && lists.includes("graph") ? (picks[0].tries[0].startsWith("{") ? ["'F'", "3"] : ["3", "'D'"])
      : /target|goal/i.test(name) ? (sortedBefore ? ["7", "9"] : nodes === "tree" ? ["3", "7"] : /\+|-/.test(code) ? ["9", "7", "5"] : ["7", "4"]) : /amount/i.test(name) ? ["6", "3"] : /^k$/i.test(name) || (/^n$/i.test(name) && nodes === "list") ? ["2", "3", "1"] : nodes === "tree" && /^[pq]$/i.test(name) ? (/^p$/i.test(name) ? ["1", "5"] : ["3", "7"]) : /^(?:val|key|x)$/i.test(name) && nodes ? ["3", "2"] : /capacity|^w$/i.test(name) ? ["7", "5"] : /num\w*(?:courses|nodes)|^v$/i.test(name) || (/^n$/i.test(name) && picks.some((x) => x.tries[0].startsWith("[[0, 1]"))) ? ["4", "3"] : has(/palindrom/i) ? ["121", "123"] : has(/reverse|digit/i) ? ["123", "45"] : has(/sieve|prime/i) ? ["12", "7"] : ["5", "4", "3"]));
  }
  // an unnamed second graph edge list goes before or after its size: LeetCode writes both orders
  if (!picks.length) return f.params.length ? undefined : { of: f.of, tries: [[]] };
  if (picks.some((x) => x.tries[0].startsWith("[[0, 1]"))) for (const p of picks) if (/^(?:n|v|num\w*)$/i.test(p.name) && p.is === "value" && !p.tries[0].startsWith("[")) p.tries = ["4", "3"];
  return { of: f.of, tries: [0, 1, 2].map((k) => picks.map((p) => ({ name: p.name.slice(0, 24), is: p.is, text: p.tries[Math.min(k, p.tries.length - 1)] }))) };
}
