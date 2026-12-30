// AC.04 D2 and D3: recorded answers equal real JavaScript, and hostile or endless code goes nowhere.
import assert from "node:assert/strict";
import { Stop, readCode, runCode } from "./run-code";

const ours = (code: string, call: string) => runCode(readCode(code), call).result;
const bare = (x: unknown): unknown => (x instanceof Map ? [...x].map(bare) : x instanceof Set ? [...x].map(bare) : Array.isArray(x) ? Array.from(x, bare) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, bare(v)])) : x);

const PROBLEMS: Record<string, [string, ...string[]]> = {
  "biggest window": ["function f(nums, k) { let s = 0, m = -Infinity; for (let r = 0; r < nums.length; r++) { s += nums[r]; if (r >= k - 1) { m = Math.max(m, s); s -= nums[r - k + 1]; } } return m; }", "f([2, 1, 5, 1, 3, 2], 3)"],
  "two sum": ["var twoSum = function (nums, target) { const seen = new Map(); for (let i = 0; i < nums.length; i++) { const need = target - nums[i]; if (seen.has(need)) return [seen.get(need), i]; seen.set(nums[i], i); } return []; };", "twoSum([2, 7, 11, 15], 9)", "twoSum([1], 5)"],
  "binary search": ["const f = (a, t) => { let lo = 0, hi = a.length - 1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (a[mid] === t) return mid; else if (a[mid] < t) lo = mid + 1; else hi = mid - 1; } return -1; };", "f([1, 3, 5, 7, 9], 7)", "f([1, 3], 4)"],
  "bubble sort": ["function f(a) { for (let i = 0; i < a.length; i++) for (let j = 0; j < a.length - i - 1; j++) if (a[j] > a[j + 1]) [a[j], a[j + 1]] = [a[j + 1], a[j]]; return a; }", "f([5, 1, 4, 2, 8])"],
  "insertion sort": ["function f(a) { for (var i = 1; i < a.length; i++) { var k = a[i], j = i - 1; while (j >= 0 && a[j] > k) { a[j + 1] = a[j]; j--; } a[j + 1] = k; } return [i, a]; }", "f([5, 1, 4, 2, 8])"],
  "merge sort": ["function s(a) { if (a.length < 2) return a; const m = Math.floor(a.length / 2), l = s(a.slice(0, m)), r = s(a.slice(m)), o = []; while (l.length && r.length) o.push(l[0] <= r[0] ? l.shift() : r.shift()); return [...o, ...l, ...r]; }", "s([5, 1, 4, 2, 8, 3])"],
  "brackets": ["function f(s) { const m = { ')': '(', ']': '[' }, st = []; for (const c of s) { if (c in m) { if (st.pop() !== m[c]) return false; } else st.push(c); } return !st.length; }", "f('([])')", "f('([)]')"],
  "longest substring": ["function f(s) { const seen = {}; let l = 0, best = 0; for (let r = 0; r < s.length; r++) { if (seen[s[r]] >= l) l = seen[s[r]] + 1; seen[s[r]] = r; best = Math.max(best, r - l + 1); } return best; }", "f('abcabcbb')"],
  "anagram groups": ["function f(w) { const g = new Map(); for (const x of w) { const k = x.split('').sort().join(''); if (!g.has(k)) g.set(k, []); g.get(k).push(x); } return [...g.values()]; }", "f(['eat', 'tea', 'tan', 'ate', 'nat', 'bat'])"],
  "paths in a grid": ["function f(m, n) { const d = Array.from({ length: m }, () => new Array(n).fill(1)); for (let r = 1; r < m; r++) for (let c = 1; c < n; c++) d[r][c] = d[r - 1][c] + d[r][c - 1]; return d; }", "f(3, 4)"],
  "coin change": ["function f(c, a) { const d = Array(a + 1).fill(Infinity); d[0] = 0; for (const x of c) for (let i = x; i <= a; i++) d[i] = Math.min(d[i], d[i - x] + 1); return d[a] === Infinity ? -1 : d[a]; }", "f([1, 2, 5], 11)", "f([2], 3)"],
  "kadane": ["function f(a) { let c = a[0], b = a[0]; a.slice(1).forEach((x) => { c = Math.max(x, c + x); b = Math.max(b, c); }); return b; }", "f([-2, 1, -3, 4, -1, 2, 1, -5, 4])"],
  "container with most water": ["function f(h) { let i = 0, j = h.length - 1, m = 0; while (i < j) { m = Math.max(m, (j - i) * Math.min(h[i], h[j])); h[i] < h[j] ? i++ : j--; } return m; }", "f([1, 8, 6, 2, 5, 4, 8, 3, 7])"],
  "next greater": ["function f(a) { const o = new Array(a.length).fill(-1), st = []; for (let i = 0; i < a.length; i++) { while (st.length && a[st[st.length - 1]] < a[i]) o[st.pop()] = a[i]; st.push(i); } return o; }", "f([2, 1, 2, 4, 3])"],
  "counts": ["function f(s) { return Object.entries([...s].reduce((o, c) => { o[c] = (o[c] || 0) + 1; return o; }, {})).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); }", "f('banana')"],
  "common prefix": ["function f(w) { let p = w[0]; for (const x of w) while (!x.startsWith(p)) p = p.slice(0, -1); return p; }", "f(['flower', 'flow', 'flight'])"],
  "roman": ["function f(s) { const v = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }; let t = 0; for (let i = 0; i < s.length; i++) t += v[s[i]] < v[s[i + 1]] ? -v[s[i]] : v[s[i]]; return t; }", "f('MCMXCIV')"],
  "switch and do": ["function f(a) { let t = 0, i = 0; do { switch (a[i]) { case '+': t++; break; case '-': t--; break; default: t = 0; } i++; } while (i < a.length); return `${t}`; }", "f(['+', '+', '-', '+'])"],
  "each turn has its own variable": ["function f() { const g = []; for (let i = 0; i < 3; i++) g.push(() => i); return g.map((h) => h()); }", "f()"],
  "linked list class": ["class Node { constructor(v, next = null) { this.v = v; this.next = next; } } class List { #n = 0; head = null; add(v) { const x = new Node(v); if (!this.head) this.head = x; else { let c = this.head; while (c.next) c = c.next; c.next = x; } this.#n++; return this; } get size() { return this.#n; } toArray() { const o = []; for (let c = this.head; c; c = c.next) o.push(c.v); return o; } } function f(a) { const l = new List(); a.forEach((x) => l.add(x)); return [l.size, l.toArray(), Object.keys(l)]; }", "f([3, 1, 2])"],
  "function used with new": ["function ListNode(val, next) { this.val = val === undefined ? 0 : val; this.next = next === undefined ? null : next; } var f = function (a) { let d = new ListNode(), t = d; for (const x of a) { t.next = new ListNode(x); t = t.next; } let p = null, c = d.next; while (c) { const n = c.next; c.next = p; p = c; c = n; } return p; };", "f([1, 2, 3])"],
  "class that extends, super, static and set": ["class A { static made = 0; static make(...a) { A.made++; return new this(...a); } constructor(n) { this.n = n; } hi() { return 'A' + this.n; } set twice(x) { this.n = x * 2; } get twice() { return this.n * 2; } } class B extends A { k = this.n + 1; hi() { return super.hi() + 'B' + this.k; } } class C extends B { constructor(x) { super(x + 1); this.z = 1; } } function f() { const b = B.make(3), c = new C(5); b.twice = 5; return [b.hi(), b.twice, c.hi(), c.z, A.made, b instanceof A, b instanceof C, c instanceof B, [] instanceof Array, typeof A, A.name]; }", "f()"],
  "this in arrows, call, apply and bind": ["function f() { const o = { n: 2, all(a) { return a.map((x) => x * this.n); } }; function g(a, b) { return this.n + a + b; } return [o.all([1, 2]), g.call(o, 1, 2), g.apply(o, [3, 4]), g.bind(o, 5)(6)]; }", "f()"],
  "tree insert and walk": ["class T { constructor(v) { this.v = v; this.left = this.right = null; } } class Bst { constructor() { this.root = null; } insert(v) { const go = (n) => { if (!n) return new T(v); if (v < n.v) n.left = go(n.left); else n.right = go(n.right); return n; }; this.root = go(this.root); } walk(n = this.root, o = []) { if (n) { this.walk(n.left, o); o.push(n.v); this.walk(n.right, o); } return o; } } function f(a) { const b = new Bst(); for (const x of a) b.insert(x); return [b.walk(), b.root]; }", "f([5, 2, 8, 1, 9])"],
  "?. skips the rest": ["function f() { const a = null, b = { c: { d: 1 } }; return [a?.b.c.d, a?.b(), b?.c.d, b.x?.y.z, b.c?.d]; }", "f()"],
  "method of a class as the call": ["class Solution { twice(a) { return a.map((x) => this.one(x)); } one(x) { return x * 2; } }", "new Solution().twice([1, 2])"],
  "loose equality and text": ["function f() { return [null == undefined, 0 == '', '1' == 1, [1, 2] + '', 1 + '2', '3' * '4', typeof missing, [10, 9, 1].sort()]; }", "f()"],
};
test.each(Object.entries(PROBLEMS))("same answer as JavaScript: %s", (_, [code, ...calls]) => {
  for (const call of calls) assert.deepEqual(bare(ours(code, call)), bare((0, eval)(`(() => { ${code}; return ${call}; })()`))); // our own text, never a learner's
});

const HOSTILE: [string, string, Stop["why"]][] = [
  ["while (true) {}", "f()", "loop"], ["return f();", "f()", "loop"], ["let s = 'a'; while (true) s += s;", "f()", "loop"], ["const a = [1]; while (true) a.push(...a);", "f()", "loop"],
  ["let a = [1]; for (let i = 0; i < 60; i++) a = [a, a]; return a + '';", "f()", "unsupported"], ["const a = []; a.push(a); return a.join();", "f()", "unsupported"],
  ["const a = Array(5000).fill(0), b = Array(5000).fill(a), c = Array(5000).fill(b); return c.flat(3);", "f()", "loop"], ["const a = Array(5000).fill(0), b = Array(5000).fill(a); return [].concat(...b);", "f()", "loop"],
  ["const k = []; while (true) k.push(Array(5000).fill(0));", "f()", "loop"], ["return Array(1e9);", "f()", "loop"], ["return 'x'.repeat(1e9);", "f()", "loop"], ["return 'x'.padEnd(1e9);", "f()", "loop"], ["const a = []; a[1e9] = 1;", "f()", "loop"], ["const a = []; a.length = 1e9;", "f()", "loop"],
  ["return 9n ** 9n;", "f()", "unsupported"], ["return /(a+)+$/.test('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!');", "f()", "unsupported"],
  ["return [].constructor.constructor('return process')();", "f()", "unsupported"], ["return f.constructor('return process')();", "f()", "unsupported"], ["return Math.max.call;", "f()", "unsupported"], ["return ''['constructor'];", "f()", "unsupported"], ["return ({})['const' + 'ructor'];", "f()", "unsupported"], ["return ({})[['__proto__']];", "f()", "unsupported"],
  ["const o = {}; o.__proto__ = { x: 1 };", "f()", "unsupported"], ["return Object.fromEntries([['__proto__', 1]]);", "f()", "unsupported"], ["Math.max = 1;", "f()", "unsupported"], ["Math = 1;", "f()", "unsupported"], ["delete Math.max;", "f()", "unsupported"],
  ["return process.env;", "f()", "unsupported"], ["return require('fs');", "f()", "unsupported"], ["return globalThis;", "f()", "unsupported"], ["return fetch('http://x');", "f()", "unsupported"], ["return eval('1');", "f()", "unsupported"], ["return this;", "f()", "unsupported"], ["return arguments;", "f()", "unsupported"], ["return import('fs');", "f()", "unsupported"],
  ["class A { constructor() { return A; } } return new A().constructor;", "f()", "unsupported"], ["class A {} return A.prototype;", "f()", "unsupported"], ["class A {} A.__proto__ = 1;", "f()", "unsupported"], ["class A { ['const' + 'ructor']() {} }", "f()", "unsupported"], ["class A extends Array {} return new A();", "f()", "unsupported"], ["return f.call.constructor;", "f()", "unsupported"], ["return f.bind(null).constructor;", "f()", "unsupported"],
  ["class A { x = new A(); } new A();", "f()", "loop"], ["class A { get a() { return this.a; } } return new A().a;", "f()", "loop"], ["class A { constructor() { this.a = []; while (true) this.a.push(new Object()); } } new A();", "f()", "unsupported"], ["class A {} A();", "f()", "crash"], ["class A { constructor() { this.x = 1; } } class B extends A { constructor() { this.y = 1; } } new B();", "f()", "crash"], ["class A { toString() { return 'x'; } } return '' + new A();", "f()", "unsupported"],
  ["return new Function('return 1')();", "f()", "unsupported"], ["return null.x;", "f()", "crash"], ["const x = 1; x = 2;", "f()", "crash"], ["throw 1;", "f()", "crash"], ["return [1].map(Math.max.constructor);", "f()", "unsupported"],
];
test.each(HOSTILE)("refused: %s", (body, call, why) => {
  const from = Date.now();
  assert.throws(() => ours(`function f() { ${body} }`, call), (e) => e instanceof Stop && e.why === why);
  assert.ok(Date.now() - from < 1000);
});
test("code nested very deep is refused, not a crash of the service", () => {
  assert.throws(() => ours(`function f() { return ${"[".repeat(3000)}${"]".repeat(3000)}; }`, "f()"));
  assert.throws(() => readCode("(".repeat(12000)));
});
test("a look can read and compute, and can never change the run", () => {
  const code = "function f() { const a = [3, 1, 2]; let i = 0; i++; return a; }", tried: string[] = [];
  const { result } = runCode(readCode(code), "f()", (n, look) => {
    if (n.type !== "ReturnStatement") return;
    assert.equal(look("a[i] + a.length"), 4); assert.deepEqual(look("[...a].map((x) => x * 2)"), [6, 2, 4]);
    for (const e of ["a.push(1)", "a.sort()", "a.pop()", "i++", "i = 5", "a[0] = 9", "a.length = 0", "[1].forEach(() => { i = 9; })"]) { try { look(e); } catch { tried.push(e); } }
  });
  assert.equal(tried.length, 16, "all 8 refused, before the line and after it"); assert.deepEqual(result, [3, 1, 2]);
});
test("setup before the example runs, and the example itself does not run twice", () => {
  assert.equal(ours("const a = []; function f(x) { return x.length; } a.push(1); a.push(2); console.log(f(a)); a.push(3);", "f(a)"), 2);
});
test("calls of the code are told as they start and end, and a look tells none", () => {
  const seen: string[] = [];
  runCode(readCode("function fib(n) { if (n < 2) return n; return fib(n - 1) + fib(n - 2); }"), "fib(2)", (n, look, m) => { if (n.type === "IfStatement" && m === "reached") assert.equal(look("fib(3)"), 2); }, (m, c, _, v) => seen.push(`${m} ${c.name}(${c.args}) ${m === "end" ? v : ""}`));
  assert.deepEqual(seen, ["start fib(2) ", "start fib(1) ", "end fib(1) 1", "start fib(0) ", "end fib(0) 0", "end fib(2) 1"]);
});
