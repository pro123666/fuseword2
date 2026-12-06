/**
 * dom.js — the four DOM helpers the whole game uses. No framework, no template strings, so every
 * screen can be built and patched by hand and there is no innerHTML path for user data to leak in.
 */

/** E("div", { class: "card", onclick }, child, child …) → element. Style objects are allowed. */
export function E(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "html") node.innerHTML = value;
    else if (key === "style" && typeof value === "object") Object.assign(node.style, value);
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, "");
    else node.setAttribute(key, String(value));
  }
  for (const kid of kids.flat(4)) {
    if (kid === null || kid === undefined || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function text(node, value) {
  const next = String(value);
  if (node.textContent !== next) node.textContent = next;
  return node;
}

export function classed(node, name, on) {
  node.classList.toggle(name, !!on);
  return node;
}

/** 0 → "0", 1234 → "1,234": scores are read at a glance, so group them. */
export function fmt(n) {
  return Math.round(n).toLocaleString("en-US");
}

/** "MM:SS" for the blitz clock. */
export function clock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** A score that floats up from a tile and fades. Purely decorative, never blocks a click. */
export function floatText(host, x, y, label, kind = "good") {
  const node = E("span", { class: "float", text: label, style: { left: `${x}px`, top: `${y}px` } });
  if (kind === "bad") node.style.color = "var(--bad)";
  host.append(node);
  setTimeout(() => node.remove(), 900);
}

/** Trap the pointer inside the stage for the floating numbers. */
export function stageOrigin(host) {
  const rect = host.getBoundingClientRect();
  return { rect, host };
}
