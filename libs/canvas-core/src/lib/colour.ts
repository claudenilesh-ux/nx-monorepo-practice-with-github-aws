// Colour helpers that import nothing, so any drawing file can use them.
export const channels = (hex: string) => { const n = parseInt(hex.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export const hex = (c: number[]) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
export const mixed = (a: string, b: string, k: number) => { const x = channels(a), y = channels(b); return hex(x.map((v, i) => v + (y[i] - v) * k)); };
export const isDark = (paper?: string) => { const m = paper?.match(/^#([0-9a-f]{6})$/i); if (!m) return false; const n = parseInt(m[1], 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 110; };
