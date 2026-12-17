// the web UI's colour tokens (libs/ui-web/src/Tutor.tsx CSS variables) as values React Native can use, plus the
// soft tints the mobile screens use, in a light and a dark set. C is one object whose values swap when the
// appearance changes (Settings: System / Light / Dark); styles made with themed() are rebuilt on the next render,
// so nothing remounts (a lesson that is drawing keeps going). The whiteboard itself stays light, like paper.
// inverse: the fill of a picked button or tab (white icons on it in both sets)
const LIGHT = {
  base: "#f4f5f8", surface: "#ffffff", hover: "#eef0f6", accent: "#fc575b", accentSoft: "#ffe8e8", text: "#172454", muted: "#5d6b82",
  border: "#e6e8ee", line: "#d6d9e0", control: "#7c879c", error: "#b91c1c", errorSoft: "#fff5f4", errorLine: "#fbd9d5",
  learning: "#2463eb", learningSoft: "#e8efff", paper: "#fbfaf7", mint: "#2f9e44", mintSoft: "#e6f6ea", sun: "#f08c00",
  inverse: "#172454", tint: "rgba(23,36,84,0.06)", glass: "rgba(255,255,255,0.05)", glassStrong: "rgba(255,255,255,0.12)", rim: "rgba(255,255,255,0.7)",
};
const DARK: typeof LIGHT = {
  base: "#0f1320", surface: "#1a2030", hover: "#232a3d", accent: "#fc575b", accentSoft: "#3a1f25", text: "#e8ecf6", muted: "#a3adc2",
  border: "#2a3247", line: "#2f3850", control: "#7d879c", error: "#f87171", errorSoft: "#2c1a20", errorLine: "#5c2a31",
  learning: "#5b8cff", learningSoft: "#1d2a4d", paper: "#1a2030", mint: "#3fb85a", mintSoft: "#183324", sun: "#f5a524",
  inverse: "#4b5fa6", tint: "rgba(255,255,255,0.08)", glass: "rgba(26,32,48,0.1)", glassStrong: "rgba(26,32,48,0.2)", rim: "rgba(255,255,255,0.18)",
};
export const C = { ...LIGHT };
export type Appearance = "system" | "light" | "dark";
export type Paper = "dots" | "grid" | "lines" | "plain"; // the board's background (Settings)
let gen = 0, darkNow = false;
export const isDark = () => darkNow;
// switch the tokens; true when they changed
export function applyTheme(dark: boolean) {
  if (dark === darkNow) return false;
  darkNow = dark; Object.assign(C, dark ? DARK : LIGHT); gen++;
  return true;
}
// a stylesheet that is made again from C after the appearance changes
export function themed<T extends object>(make: () => T): T {
  let made = make(), at = gen;
  return new Proxy({} as T, { get: (_, k) => { if (at !== gen) { made = make(); at = gen; } return made[k as keyof T]; } });
}
