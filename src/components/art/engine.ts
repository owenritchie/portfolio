export type Frame = { x: number; y: number; over: number; dt: number; touch: boolean };
type Paint = (f: Frame) => boolean;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const soft = (f: Frame, rate: number) => 1 - Math.exp(-rate * f.dt);
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const small = matchMedia('(max-width: 768px)');
const noHover = matchMedia('(hover: none)');

const mouse = { x: 0, y: 0, in: false };
let paint: Paint | undefined;
let stage: HTMLElement;
let raf = 0;
let last = 0;
let until = 0;
let f: Frame | undefined;

const tick = (t: number) => {
  raf = 0;
  if (!paint || calm.matches) return;
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
  last = t;
  const b = stage.getBoundingClientRect();
  const x = mouse.x - b.left;
  const y = mouse.y - b.top;
  const over = mouse.in && y >= 0 ? 1 : 0;
  f ??= { x, y, over: 0, dt, touch: false };
  f.dt = dt;
  f.touch = noHover.matches;
  if (over) {
    if (f.over < 0.05) Object.assign(f, { x, y });
    f.x += (x - f.x) * soft(f, 11);
    f.y += (y - f.y) * soft(f, 11);
  }
  f.over += (over - f.over) * soft(f, 6);
  if (paint(f) || t < until) raf = requestAnimationFrame(tick);
};

export const wake = () => {
  until = performance.now() + 1300;
  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
};

export const start = (s: HTMLElement, make: (s: HTMLElement) => Paint) => {
  if (calm.matches) return;
  stage = s.querySelector<HTMLElement>('.stage')!;
  paint = make(s);
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    Object.assign(mouse, { x: e.clientX, y: e.clientY, in: !(e.target as Element).closest?.('dialog') });
    wake();
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mouse.in = false; });
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', wake);
  wake();
};
