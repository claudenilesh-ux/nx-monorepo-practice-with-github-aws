// AC.05: a card for any JavaScript or TypeScript. Every answer is compared with real JavaScript (D2), bad and hostile
// examples are refused (D3, D4). No AI call.
import assert from "node:assert/strict";
import { stripTypeScriptTypes } from "node:module";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { STEP_LIMITS, cleanSteps, drawing, type LineView } from "../../../../libs/canvas-core/src";
import { shown } from "./lines";
import { linked } from "./pictures";
import { handleSteps, lineCard } from "./steps";

/** The answer as a card writes it; written again here, so the test does not trust the code it checks. */
const read = (x: unknown): string => { const n = x as { val: unknown; next?: unknown } | null; if (!n || typeof n !== "object" || !("next" in n)) return shown(x); const out: unknown[] = []; for (let k = n as typeof n | null; k; k = k.next as typeof n | null) out.push(k.val); return out.join(" → "); };
const NODE = "function ListNode(val, next) { this.val = val === undefined ? 0 : val; this.next = next === undefined ? null : next; }\nfunction TreeNode(val, left, right) { this.val = val; this.left = left ?? null; this.right = right ?? null; }\n";
const PROBLEMS: Record<string, string> = {
hasCycle: `var hasCycle = function(head) {\n  let slow = head, fast = head;\n  while (fast && fast.next) {\n    slow = slow.next;\n    fast = fast.next.next;\n    if (slow === fast) return true;\n  }\n  return false;\n};`,
middle: `function middleNode(head: ListNode | null): ListNode | null {\n  let slow = head;\n  let fast = head;\n  while (fast !== null && fast.next !== null) {\n    slow = slow!.next;\n    fast = fast.next.next;\n  }\n  return slow;\n}`,
removeNth: `function removeNthFromEnd(head, n) {\n  const dummy = new ListNode(0, head);\n  let left = dummy;\n  let right = head;\n  while (n > 0) {\n    right = right.next;\n    n--;\n  }\n  while (right) {\n    left = left.next;\n    right = right.next;\n  }\n  left.next = left.next.next;\n  return dummy.next;\n}`,
dedupe: `var deleteDuplicates = function(head) {\n  let curr = head;\n  while (curr && curr.next) {\n    if (curr.val === curr.next.val) {\n      curr.next = curr.next.next;\n    } else {\n      curr = curr.next;\n    }\n  }\n  return head;\n};`,
addTwo: `var addTwoNumbers = function(l1, l2) {\n  const dummy = new ListNode(0);\n  let tail = dummy, carry = 0;\n  while (l1 || l2 || carry) {\n    const sum = (l1 ? l1.val : 0) + (l2 ? l2.val : 0) + carry;\n    carry = Math.floor(sum / 10);\n    tail.next = new ListNode(sum % 10);\n    tail = tail.next;\n    if (l1) l1 = l1.next;\n    if (l2) l2 = l2.next;\n  }\n  return dummy.next;\n};`,
swapPairs: `function swapPairs(head) {\n  if (!head || !head.next) return head;\n  const second = head.next;\n  head.next = swapPairs(second.next);\n  second.next = head;\n  return second;\n}`,
validBST: `function isValidBST(root, low = -Infinity, high = Infinity) {\n  if (!root) return true;\n  if (root.val <= low || root.val >= high) return false;\n  return isValidBST(root.left, low, root.val) && isValidBST(root.right, root.val, high);\n}`,
inorder: `function inorderTraversal(root: TreeNode | null): number[] {\n  const out: number[] = [];\n  const stack: TreeNode[] = [];\n  let curr = root;\n  while (curr || stack.length) {\n    while (curr) {\n      stack.push(curr);\n      curr = curr.left;\n    }\n    curr = stack.pop()!;\n    out.push(curr.val);\n    curr = curr.right;\n  }\n  return out;\n}`,
symmetric: `var isSymmetric = function(root) {\n  const mirror = (a, b) => {\n    if (!a && !b) return true;\n    if (!a || !b) return false;\n    return a.val === b.val && mirror(a.left, b.right) && mirror(a.right, b.left);\n  };\n  return mirror(root.left, root.right);\n};`,
diameter: `function diameterOfBinaryTree(root) {\n  let best = 0;\n  function depth(node) {\n    if (!node) return 0;\n    const l = depth(node.left);\n    const r = depth(node.right);\n    best = Math.max(best, l + r);\n    return Math.max(l, r) + 1;\n  }\n  depth(root);\n  return best;\n}`,
lca: `var lowestCommonAncestor = function(root, p, q) {\n  let curr = root;\n  while (curr) {\n    if (p < curr.val && q < curr.val) curr = curr.left;\n    else if (p > curr.val && q > curr.val) curr = curr.right;\n    else return curr.val;\n  }\n};`,
kth: `function kthSmallest(root, k) {\n  const order = [];\n  function walk(node) {\n    if (!node) return;\n    walk(node.left);\n    order.push(node.val);\n    walk(node.right);\n  }\n  walk(root);\n  return order[k - 1];\n}`,
sumPath: `function hasPathSum(root, target) {\n  if (!root) return false;\n  if (!root.left && !root.right) return root.val === target;\n  return hasPathSum(root.left, target - root.val) || hasPathSum(root.right, target - root.val);\n}`,
bfs: `function bfs(graph, start) {\n  const seen = new Set([start]);\n  const queue = [start];\n  const order = [];\n  while (queue.length) {\n    const node = queue.shift();\n    order.push(node);\n    for (const next of graph[node]) {\n      if (!seen.has(next)) {\n        seen.add(next);\n        queue.push(next);\n      }\n    }\n  }\n  return order;\n}`,
paths: `var allPathsSourceTarget = function(graph) {\n  const out = [];\n  const walk = (node, path) => {\n    if (node === graph.length - 1) {\n      out.push([...path, node]);\n      return;\n    }\n    for (const next of graph[node]) walk(next, [...path, node]);\n  };\n  walk(0, []);\n  return out;\n};`,
valid: `function validPath(n, edges, source, destination) {\n  const graph = new Map();\n  for (let i = 0; i < n; i++) graph.set(i, []);\n  for (const [a, b] of edges) {\n    graph.get(a).push(b);\n    graph.get(b).push(a);\n  }\n  const seen = new Set([source]);\n  const stack = [source];\n  while (stack.length) {\n    const node = stack.pop();\n    if (node === destination) return true;\n    for (const next of graph.get(node)) {\n      if (!seen.has(next)) {\n        seen.add(next);\n        stack.push(next);\n      }\n    }\n  }\n  return false;\n}`,
fib: `function fib(n: number): number {\n  if (n < 2) return n;\n  return fib(n - 1) + fib(n - 2);\n}\nfib(4);`,
fact: `const factorial = (n) => {\n  if (n <= 1) return 1;\n  return n * factorial(n - 1);\n};\nconsole.log(factorial(5));`,
memo: `function climbStairs(n, memo = {}) {\n  if (n <= 2) return n;\n  if (memo[n]) return memo[n];\n  memo[n] = climbStairs(n - 1, memo) + climbStairs(n - 2, memo);\n  return memo[n];\n}`,
permute: `function permute(nums) {\n  const out = [];\n  const go = (path, rest) => {\n    if (!rest.length) {\n      out.push(path);\n      return;\n    }\n    for (let i = 0; i < rest.length; i++) {\n      go([...path, rest[i]], [...rest.slice(0, i), ...rest.slice(i + 1)]);\n    }\n  };\n  go([], nums);\n  return out;\n}\npermute([1, 2, 3]);`,
minStack: `class MinStack {\n  constructor() {\n    this.stack = [];\n    this.mins = [];\n  }\n  push(x) {\n    this.stack.push(x);\n    const min = this.mins.length ? Math.min(this.mins[this.mins.length - 1], x) : x;\n    this.mins.push(min);\n  }\n  pop() {\n    this.mins.pop();\n    return this.stack.pop();\n  }\n  getMin() {\n    return this.mins[this.mins.length - 1];\n  }\n}\nconst s = new MinStack();\ns.push(5);\ns.push(2);\ns.push(7);\ns.pop();\ns.pop();\nconst answer = s.getMin();`,
queue2: `class MyQueue<T> {\n  private inbox: T[] = [];\n  private outbox: T[] = [];\n  push(x: T): void {\n    this.inbox.push(x);\n  }\n  pop(): T | undefined {\n    if (!this.outbox.length) {\n      while (this.inbox.length) this.outbox.push(this.inbox.pop()!);\n    }\n    return this.outbox.pop();\n  }\n}\nconst q = new MyQueue<number>();\nq.push(1);\nq.push(2);\nq.push(3);\nconst answer = q.pop();`,
linkedClass: `class Node {\n  constructor(val) {\n    this.val = val;\n    this.next = null;\n  }\n}\nclass LinkedList {\n  constructor() {\n    this.head = null;\n    this.size = 0;\n  }\n  add(val) {\n    const node = new Node(val);\n    if (!this.head) {\n      this.head = node;\n    } else {\n      let curr = this.head;\n      while (curr.next) curr = curr.next;\n      curr.next = node;\n    }\n    this.size++;\n  }\n}\nconst list = new LinkedList();\nlist.add(3);\nlist.add(8);\nlist.add(5);\nconst answer = list.size;`,
rob: `var rob = function(nums) {\n  let prev = 0, best = 0;\n  for (const n of nums) {\n    const next = Math.max(best, prev + n);\n    prev = best;\n    best = next;\n  }\n  return best;\n};`,
coin: `function coinChange(coins: number[], amount: number): number {\n  const dp: number[] = new Array(amount + 1).fill(Infinity);\n  dp[0] = 0;\n  for (let a = 1; a <= amount; a++) {\n    for (const c of coins) {\n      if (c <= a) dp[a] = Math.min(dp[a], dp[a - c] + 1);\n    }\n  }\n  return dp[amount] === Infinity ? -1 : dp[amount];\n}`,
water: `function maxArea(height) {\n  let left = 0;\n  let right = height.length - 1;\n  let best = 0;\n  while (left < right) {\n    const area = Math.min(height[left], height[right]) * (right - left);\n    best = Math.max(best, area);\n    if (height[left] < height[right]) left++;\n    else right--;\n  }\n  return best;\n}`,
longest: `var lengthOfLongestSubstring = function(s) {\n  const seen = new Set();\n  let left = 0, best = 0;\n  for (let right = 0; right < s.length; right++) {\n    while (seen.has(s[right])) {\n      seen.delete(s[left]);\n      left++;\n    }\n    seen.add(s[right]);\n    best = Math.max(best, right - left + 1);\n  }\n  return best;\n};`,
consecutive: `function longestConsecutive(nums) {\n  const set = new Set(nums);\n  let best = 0;\n  for (const n of set) {\n    if (!set.has(n - 1)) {\n      let end = n;\n      while (set.has(end + 1)) end++;\n      best = Math.max(best, end - n + 1);\n    }\n  }\n  return best;\n}`,
mergeIv: `function merge(intervals: number[][]): number[][] {\n  intervals.sort((a, b) => a[0] - b[0]);\n  const out = [intervals[0]];\n  for (let i = 1; i < intervals.length; i++) {\n    const last = out[out.length - 1];\n    if (intervals[i][0] <= last[1]) {\n      last[1] = Math.max(last[1], intervals[i][1]);\n    } else {\n      out.push(intervals[i]);\n    }\n  }\n  return out;\n}`,
rotting: `function orangesRotting(grid) {\n  const queue = [];\n  let fresh = 0, minutes = 0;\n  for (let r = 0; r < grid.length; r++)\n    for (let c = 0; c < grid[0].length; c++) {\n      if (grid[r][c] === 2) queue.push([r, c]);\n      if (grid[r][c] === 1) fresh++;\n    }\n  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];\n  while (queue.length && fresh > 0) {\n    const size = queue.length;\n    for (let i = 0; i < size; i++) {\n      const [r, c] = queue.shift();\n      for (const [dr, dc] of dirs) {\n        const nr = r + dr, nc = c + dc;\n        if (grid[nr] && grid[nr][nc] === 1) {\n          grid[nr][nc] = 2;\n          fresh--;\n          queue.push([nr, nc]);\n        }\n      }\n    }\n    minutes++;\n  }\n  return fresh === 0 ? minutes : -1;\n}\norangesRotting([[2, 1, 1], [1, 1, 0], [0, 1, 1]]);`,
};

const lines = (code: string): LineView => { const l = lineCard(code)?.card?.lines; assert.ok(l, "no card"); return l; };
const views = (l: LineView) => [...new Set(l.frames.flatMap((f) => f.views.map((v) => v.kind)))];

describe("D2: 30 problems give the answer real JavaScript gives", () => {
  test.each(Object.entries(PROBLEMS))("%s", (_, code) => {
    const l = lines(code), js = NODE + stripTypeScriptTypes(code).replace(/console\.log\((.*)\);/, "$1;"), last = l.frames[l.frames.length - 1];
    if (code.includes("const answer")) { assert.equal(last.tiles[l.tiles.indexOf("answer")], shown(new Function(`${js}; return answer;`)())); return; }
    assert.ok(l.example);
    const args = l.example.args.map((a) => (a.is === "value" ? a.text : `made(${JSON.stringify(a.text)}, "${a.is}")`)).join(", ");
    const real = read(new Function("made", `${js}; return ${l.example.of}(${args});`)((t: string, is: "list" | "tree") => linked(JSON.parse(t), is, "val")));
    assert.ok(last.say.endsWith(` ${real}.`), `${last.say} but JavaScript gives ${real}`);
  });
  test("every card passes the check a renderer trusts, and every picture stays inside its space", () => {
    for (const [name, code] of Object.entries(PROBLEMS)) {
      const card = lineCard(code)?.card; assert.deepEqual(JSON.parse(JSON.stringify(cleanSteps(card))), JSON.parse(JSON.stringify(card)), name);
      for (const f of card?.lines?.frames ?? []) for (const v of f.views) if (v.kind === "list" || v.kind === "tree" || v.kind === "graph") {
        const { h, shapes } = drawing(v); for (const s of shapes) if (s.s !== "path") assert.ok(s.x >= -1 && s.x <= 361 && s.y >= 0 && s.y <= h, `${name}: ${JSON.stringify(s)} outside ${h}`);
      }
    }
  });
});
test("R1, R2: each shape gets its own picture", () => {
  assert.deepEqual(views(lines(PROBLEMS.middle)), ["list"]); assert.ok(views(lines(PROBLEMS.diameter)).includes("tree"));
  assert.ok(views(lines(PROBLEMS.bfs)).includes("graph")); assert.deepEqual(views(lines(PROBLEMS.fib)), ["tree", "calls"]);
});
test("R4: the example ARCHLOOM picks is marked, the learner's own is not", () => {
  assert.equal(lines(PROBLEMS.rob).example?.picked, true); assert.equal(lines(PROBLEMS.fib).example?.picked, undefined);
});
test("R5: a long run stops at the limit and still tells the real answer", () => {
  const l = lines(PROBLEMS.rotting); assert.equal(l.frames.length, STEP_LIMITS.lines + 1); assert.match(l.frames[l.frames.length - 1].say, /The answer is 4\.$/);
});
test("R6: a crash and an endless loop show the steps up to there", () => {
  const crash = lines("function f(a) {\n  let x = a[0];\n  x = x + 1;\n  return a[9].val;\n}\nf([1, 2]);"), stop = crash.frames[crash.frames.length - 1]; assert.match(stop.say, /stops here with a mistake/); assert.equal(stop.line, 4);
  const endless = lines("function f(n) {\n  while (n > 0) {\n    n = n + 1;\n  }\n}\nf(1);"); assert.match(endless.frames[endless.frames.length - 1].say, /never finishes/);
});
test("R8: code that cannot run says why, on which line, and what to do", () => {
  const net = lineCard("async function top(id) {\n  const r = await fetch('/x');\n  return r;\n}")?.card?.stuck; assert.match(net?.why ?? "", /outside the code, such as the internet/); assert.ok(net?.todo);
  const json = lineCard("function f(a) {\n  return JSON.parse(a);\n}\nf('1');")?.card?.stuck; assert.equal(json?.line, 2);
  assert.match(lineCard("function f(g) {\n  return g(1);\n}")?.card?.stuck?.why ?? "", /no example to run/);
  assert.equal(lineCard("def f(a):\n  return a"), undefined);
});

describe("R3: the learner's own example", () => {
  const post = async (code: string, example: unknown) => { const r = await handleSteps(new Request("http://x", { method: "POST", body: JSON.stringify({ code, example }) })), o = await r.json() as { error?: string; steps?: { lines: LineView } }; return { status: r.status, error: o.error, last: o.steps?.lines.frames.at(-1)?.say }; };
  const SUM = "function f(a) {\n  let s = 0;\n  for (const x of a) s += x;\n  return s;\n}", one = (text: string, of = "f") => ({ of, args: [{ name: "a", text, is: "value" }] });
  test("a new example is run; a list keeps its order", async () => {
    assert.deepEqual(await post(SUM, one("[4, 5]")), { status: 200, error: undefined, last: "Return the answer: 9." });
    assert.equal((await post(PROBLEMS.dedupe, { of: "deleteDuplicates", args: [{ name: "head", text: "7, 7, 8", is: "list" }] })).last, "Return the answer: 7 → 8.");
  });
  test("a mistake is told in words", async () => {
    assert.match((await post(SUM, one("[4, "))).error ?? "", /a is not written like a value/); assert.match((await post(SUM, one(""))).error ?? "", /Type a value for a/);
    assert.match((await post(PROBLEMS.dedupe, { of: "deleteDuplicates", args: [{ name: "head", text: "9, x", is: "list" }] })).error ?? "", /numbers with commas/);
  });
  test.each(["(() => { while (true) {} })()", "process.exit()", "require('fs')", "globalThis", "this.constructor.constructor('return process')()", "''.constructor.constructor('return 1')()", "import('fs')", "new Array(1e9)", "'x'.repeat(1e9)", "[].constructor", "({}).__proto__"])("a hostile value never runs: %s", async (text) => {
    const from = Date.now(), r = await post(SUM, one(text)); assert.equal(r.status, 422); assert.ok(r.error); assert.ok(Date.now() - from < 3000);
  });
  test.each(["process.exit", "eval", "constructor", "f(1)", "new Function().call", "f; g"])("a hostile function name never runs: %s", async (of) => { const r = await post(SUM, one("[1]", of)); assert.ok(r.status === 422 || r.status === 400, String(r.status)); });
  test("nothing readable: 400", async () => { assert.equal((await post("", one("[1]"))).status, 400); assert.equal((await post(SUM, undefined)).status, 400); assert.equal((await post("def f(a):\n  return a", one("[1]"))).status, 400); });
});
test("D3: classes give no way out of the closed runner", () => {
  for (const body of ["return this.constructor.constructor('return process')();", "return A.constructor('return 1')();", "return Object.getPrototypeOf(this);", "return A.prototype;", "return this.__proto__;"]) {
    const out = lineCard(`class A {\n  go() {\n    ${body}\n  }\n}\nconst answer = new A().go();`), last = out?.card?.lines?.frames.at(-1);
    assert.ok(out?.card?.stuck || /mistake/.test(last?.say ?? "") || last?.tiles.every((t) => t === "none" || t === "–"), `${body}: ${JSON.stringify(last ?? out)}`);
  }
});
