import { Platform } from "react-native";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface WebElement {
  closest(selector: string): WebElement | null;
  getAttribute(name: string): string | null;
}
interface WebMouseEvent {
  target: WebElement | null;
  clientX: number;
  clientY: number;
  preventDefault(): void;
}
interface WebKeyEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: { tagName?: string; isContentEditable?: boolean } | null;
  preventDefault(): void;
}
declare const document: {
  addEventListener(type: "contextmenu", handler: (event: WebMouseEvent) => void): void;
  addEventListener(type: "keydown", handler: (event: WebKeyEvent) => void): void;
  removeEventListener(type: "contextmenu", handler: (event: WebMouseEvent) => void): void;
  removeEventListener(type: "keydown", handler: (event: WebKeyEvent) => void): void;
};

const ATTR = "data-gg";

/**
 * Props that tag a view for right-click handling. React Native Web renders `dataSet` as
 * `data-*` attributes; native platforms ignore it.
 */
export function contextTarget(scope: string, kind: string, id: string): object {
  return Platform.OS === "web" ? { dataSet: { gg: `${scope}\u0001${kind}\u0001${id}` } } : {};
}

/**
 * Calls `handler` when the user right-clicks a view tagged with `contextTarget` for this scope,
 * and suppresses the browser menu there. Coordinates are window coordinates. No-op off the web.
 */
export function onContextMenu(scope: string, handler: (kind: string, id: string, x: number, y: number) => void): () => void {
  if (Platform.OS !== "web") return () => {};
  const listener = (event: WebMouseEvent) => {
    const el = event.target?.closest(`[${ATTR}]`);
    const value = el?.getAttribute(ATTR);
    if (!value) return;
    const [owner, kind, id] = value.split("\u0001");
    if (owner !== scope || !kind || id === undefined) return;
    event.preventDefault();
    handler(kind, id, event.clientX, event.clientY);
  };
  document.addEventListener("contextmenu", listener);
  return () => document.removeEventListener("contextmenu", listener);
}

export interface Shortcut {
  key: string;
  /** Ctrl on Windows and Linux, Cmd on macOS. */
  mod?: boolean;
  run(): void;
}

/**
 * Keyboard shortcuts while `isActive()` holds (the pointer is over the panel). Typing in a text
 * field only triggers modified shortcuts and Escape. No-op off the web.
 */
export function onShortcuts(isActive: () => boolean, shortcuts: () => readonly Shortcut[]): () => void {
  if (Platform.OS !== "web") return () => {};
  const listener = (event: WebKeyEvent) => {
    if (!isActive() || event.altKey) return;
    const mod = event.ctrlKey || event.metaKey;
    const tag = event.target?.tagName;
    const typing = tag === "INPUT" || tag === "TEXTAREA" || event.target?.isContentEditable === true;
    for (const s of shortcuts()) {
      if (s.key.toLowerCase() !== event.key.toLowerCase() || !!s.mod !== mod) continue;
      if (typing && !s.mod && s.key !== "Escape") continue;
      event.preventDefault();
      s.run();
      return;
    }
  };
  document.addEventListener("keydown", listener);
  return () => document.removeEventListener("keydown", listener);
}
