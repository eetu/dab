// Zoom and pan as every surface here takes them: a pinch or a ⌘/ctrl-wheel zooms at the
// pointer, and a plain wheel, which a two-finger scroll is, pans.

type At = { clientX: number; clientY: number };
type GestureLike = Event & At & { scale: number };

const WHEEL_ZOOM_SENS = 0.01;
const PINCH_GAIN = 1.6;

/** An element's listeners for them. `pan` answers whether it took the scroll: untaken, the page
 *  under it scrolls. */
export function zoomAndPan(
  zoom: (factor: number, at: At) => void,
  pan: (dx: number, dy: number) => boolean,
) {
  // Safari's trackpad pinch: `scale` is cumulative since the start, so zoom by the step.
  let last = 1;
  return {
    onwheel: (e: WheelEvent) => {
      // Chromium and Firefox deliver a trackpad pinch as ctrl+wheel.
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        // Clamped, so one big mouse notch can't jump the whole range.
        zoom(Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * WHEEL_ZOOM_SENS), e);
      } else if (pan(-e.deltaX, -e.deltaY)) e.preventDefault();
    },
    ongesturestart: (e: Event) => {
      e.preventDefault();
      last = (e as GestureLike).scale || 1;
    },
    ongesturechange: (e: Event) => {
      e.preventDefault();
      const g = e as GestureLike;
      if (last > 0 && g.scale > 0) zoom((g.scale / last) ** PINCH_GAIN, g);
      last = g.scale;
    },
    ongestureend: (e: Event) => e.preventDefault(),
  };
}

type Finger = { id: number; clientX: number; clientY: number };

/** Two fingers on glass, told from one: feed it the pointers, and it zooms and pans by how the
 *  two have moved. */
export function twoFingers(
  zoom: (factor: number, at: At) => void,
  pan: (dx: number, dy: number) => void,
) {
  let fingers: Finger[] = [];
  let was: (At & { apart: number }) | null = null;
  const now = () => {
    const [a, b] = fingers;
    return {
      apart: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY),
      clientX: (a.clientX + b.clientX) / 2,
      clientY: (a.clientY + b.clientY) / 2,
    };
  };
  const put = ({ pointerId: id, clientX, clientY }: PointerEvent) => {
    fingers = [...fingers.filter((f) => f.id !== id), { id, clientX, clientY }].sort(
      (a, b) => a.id - b.id,
    );
  };
  return {
    /** Whether the gesture is theirs now. */
    down: (e: PointerEvent) => {
      // The first on the glass: one whose lift was never heard is not still there.
      if (e.isPrimary) fingers = [];
      put(e);
      was = fingers.length < 2 ? null : now();
      return !!was;
    },
    move: (e: PointerEvent) => {
      if (fingers.some((f) => f.id === e.pointerId)) put(e);
      if (!was) return false;
      const next = now();
      if (was.apart > 0) zoom(next.apart / was.apart, next);
      pan(next.clientX - was.clientX, next.clientY - was.clientY);
      was = next;
      return true;
    },
    up: (e: PointerEvent) => {
      fingers = fingers.filter((f) => f.id !== e.pointerId);
      was = fingers.length < 2 ? null : now();
    },
  };
}
