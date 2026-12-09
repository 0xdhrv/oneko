export const debugColor = {
  panelBg: "color-mix(in srgb, var(--background) 88%, transparent)",
  panelBorder: "color-mix(in srgb, var(--border) 70%, transparent)",
  panelText: "var(--foreground)",
  panelSubtle: "var(--muted-foreground)",
  controlBg: "color-mix(in srgb, var(--muted) 72%, transparent)",
  controlBorder: "var(--border)",
  accent: "var(--ring)",
  accentStrong: "var(--primary)",
  danger: "var(--destructive)",
  dangerSoft: "color-mix(in srgb, var(--destructive) 30%, transparent)",
  trail: "color-mix(in srgb, var(--ring) 60%, transparent)",
  trailDot: "color-mix(in srgb, var(--ring) 76%, transparent)",
  gridStroke: "color-mix(in srgb, var(--muted-foreground) 18%, transparent)",
};

export const BASE_STYLE = [
  "font-family:var(--font-mono), monospace",
  "font-size:11px",
  "line-height:1.6",
  "border-radius:6px",
  `background:${debugColor.panelBg}`,
  `border:1px solid ${debugColor.panelBorder}`,
  `color:${debugColor.panelText}`,
  "width:190px",
].join(";");

const btnStyle = [
  `background:${debugColor.controlBg}`,
  `border:1px solid ${debugColor.controlBorder}`,
  `color:${debugColor.panelText}`,
  "border-radius:4px",
  "padding:2px 8px",
  "font-family:inherit",
  "font-size:11px",
  "cursor:pointer",
].join(";");

export const selectStyle = [
  `background:${debugColor.controlBg}`,
  `border:1px solid ${debugColor.controlBorder}`,
  `color:${debugColor.panelText}`,
  "border-radius:4px",
  "padding:2px 4px",
  "font-family:inherit",
  "font-size:11px",
  "cursor:pointer",
  "flex:1",
].join(";");

export function sectionLabel(text: string) {
  const d = document.createElement("div");
  d.textContent = text;
  d.style.cssText = `color:${debugColor.panelSubtle};font-weight:bold;margin-top:8px;margin-bottom:3px;font-size:10px;letter-spacing:0.05em;text-transform:uppercase;`;
  return d;
}

export function makeRow(...children: HTMLElement[]) {
  const r = document.createElement("div");
  r.style.cssText = "display:flex;gap:4px;align-items:center;margin-bottom:3px;";
  for (const c of children) {
    r.appendChild(c);
  }
  return r;
}

export function makeBtn(label: string, onClick: () => void) {
  const btn = document.createElement("button");
  btn.textContent = label;
  btn.style.cssText = btnStyle;
  btn.addEventListener("click", onClick);
  return btn;
}
