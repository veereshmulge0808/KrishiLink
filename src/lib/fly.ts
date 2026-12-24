import { prefersStill } from './motion';

const picture = (art: string, size: number) => `<svg viewBox="0 0 100 100" width="${size}" height="${size}"><use href="#crop-${art}"/></svg>`;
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
  across.innerHTML = picture(art, size);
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

/** A crop taken out of the basket hops up and falls off the screen. */
export function dropOut(from: Element | null, art: string, delay = 0) {
  if (!from || prefersStill()) return;
  const start = from.getBoundingClientRect();
  if (start.bottom < 0 || start.top > innerHeight) return;
  const falling = document.createElement('div');
  falling.setAttribute('aria-hidden', 'true');
  falling.style.cssText = `position:fixed;z-index:60;pointer-events:none;left:${start.left}px;top:${start.top}px`;
  falling.innerHTML = picture(art, start.width);
  document.body.append(falling);
  const down = innerHeight - start.top + start.height;
  falling
    .animate(
      [
        { transform: 'none', easing: 'cubic-bezier(.2, .6, .5, 1)' },
        { transform: 'translate(10px, -34px) rotate(24deg)', offset: 0.26, easing: 'cubic-bezier(.5, 0, .85, .6)' },
        { transform: `translate(46px, ${down}px) rotate(200deg)` },
      ],
      { duration: 460 + Math.sqrt(down) * 14, delay, fill: 'both' },
    )
    .finished.finally(() => falling.remove());
}
