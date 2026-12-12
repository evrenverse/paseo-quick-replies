import type { Fit } from "./pills.ts";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface Element {
  closest(selector: string): Element | null;
  readonly firstElementChild: Element | null;
  readonly parentElement: Element | null;
  readonly scrollWidth: number;
  readonly clientWidth: number;
}
declare class ResizeObserver {
  constructor(callback: () => void);
  observe(target: Element): void;
  disconnect(): void;
}

/**
 * Watches the composer's pill row around `node` and reports whether it runs past its visible edge. The app renders
 * the row as a horizontal scroll view with the test id `composer-track-scroll`.
 */
export function watchTrack(node: unknown, report: (fit: Fit) => void): () => void {
  const track = (node as Element).closest('[data-testid="composer-track-scroll"]');
  if (!track) return () => {};
  // The track sizes to its pills, so only its parent grows with the window and can bring folded replies back.
  const area = track.parentElement ?? track;
  const check = () => report({ overflow: track.scrollWidth > track.clientWidth + 1, width: area.clientWidth });
  const observer = new ResizeObserver(check);
  observer.observe(track);
  observer.observe(area);
  if (track.firstElementChild) observer.observe(track.firstElementChild);
  return () => observer.disconnect();
}
