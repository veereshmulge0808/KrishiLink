import { prefersStill } from './motion';

const visible = (element: Element) => element.getBoundingClientRect().width > 0;

/** Throws a crop from where it was tapped into the basket tab, which takes the hit. */
export function flyToBasket(from: Element | null, art: string) {
  const target = [...document.querySelectorAll('[data-basket]')].find(visible);
  if (!from || !target || prefersStill()) return;
  const start = from.getBoundingClientRect();
  const end = target.getBoundingClientRect();
  const size = 56;
  const across = document.createElement('div');
  across.setAttribute('aria-hidden', 'true');
  across.style.cssText = `position:fixed;z-index:60;pointer-events:none;width:${size}px;height:${size}px;left:${start.left + start.width / 2 - size / 2}px;top:${start.top + start.height / 2 - size / 2}px`;
  across.innerHTML = `<svg viewBox="0 0 100 100" width="${size}" height="${size}"><use href="#crop-${art}"/></svg>`;
  document.body.append(across);
  const x = end.left + end.width / 2 - (start.left + start.width / 2);
  const y = end.top + end.height / 2 - (start.top + start.height / 2);
  const duration = Math.min(800, 420 + Math.hypot(x, y) * 0.35);
  // Sideways at a steady pace, up and then down: together they make the arc of a throw
  across.animate([{ transform: 'none' }, { transform: `translateX(${x}px)` }], { duration, fill: 'forwards' });
  across.firstElementChild!
    .animate(
      [{ transform: 'none' }, { transform: `translateY(${y}px) rotate(300deg) scale(.4)` }],
      { duration, easing: y > 0 ? 'cubic-bezier(.4, -.7, .8, .7)' : 'cubic-bezier(.2, .5, .5, 1.25)', fill: 'forwards' },
    )
    .finished.then(() => {
      across.remove();
      target.animate(
        [{ transform: 'none' }, { transform: 'translateY(3px) scale(1.25, .8)' }, { transform: 'translateY(-5px) scale(.92, 1.12)' }, { transform: 'none' }],
        { duration: 380, easing: 'ease-out' },
      );
    })
    .catch(() => across.remove());
}
