import { Kind, SPRITES } from './art';
import { allView, Board, cityView, farmView, highwayView, View } from './camera';
import { LAKES } from './map';
import { HUB, places, Point, project, Route, ROUTES, share, smooth, UNIT } from './routes';

const pathOf = (points: Point[]) => `M${points.map((point) => point.map((n) => n.toFixed(2)).join(' ')).join('L')}`;
const lakes = LAKES.map((shore) => places(shore).map(project));
const middle = ([a, b]: Point, [c, d]: Point) => `${((a + c) / 2).toFixed(1)} ${((b + d) / 2).toFixed(1)}`;
/** Shores with round corners: every measured point pulls the line towards it */
const LAKE_PATH = lakes.map((shore) => `M${middle(shore[shore.length - 1], shore[0])}${shore.map((point, i) => `Q${point.map((n) => n.toFixed(1)).join(' ')} ${middle(point, shore[(i + 1) % shore.length])}`).join('')}z`).join('');

/* ---- Fields, trees and houses. They are decoration: always the same, and never on the road or in a lake ---- */
const chance = (a: number, b: number, c = 0) => {
  const value = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return value - Math.floor(value);
};
/** Far away from every road and lake is the same as this many units away: the exact distance only matters near them */
const FAR = 16;
interface Edge { x1: number; y1: number; x2: number; y2: number }
const segments: Edge[] = ROUTES.flatMap(({ road }) => road.slice(1).map(([x2, y2], i) => ({ x1: road[i][0], y1: road[i][1], x2, y2 })));
const toRoad = (x: number, y: number) => {
  let best = FAR;
  for (const { x1, y1, x2, y2 } of segments) {
    if (Math.min(x1, x2) - x > best || x - Math.max(x1, x2) > best || Math.min(y1, y2) - y > best || y - Math.max(y1, y2) > best) continue;
    const length = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    const t = length ? share(((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / length) : 0;
    best = Math.min(best, Math.hypot(x - x1 - t * (x2 - x1), y - y1 - t * (y2 - y1)));
  }
  return best;
};
const shores = lakes.map((shore) => {
  const [xs, ys] = [shore.map(([x]) => x), shore.map(([, y]) => y)];
  return { shore, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
});
const inLake = (x: number, y: number) => shores.some(({ shore, left, right, top, bottom }) => x > left && x < right && y > top && y < bottom && shore.reduce((inside, [x1, y1], i) => {
  const [x2, y2] = shore[(i + 1) % shore.length];
  return (y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !inside : inside;
}, false));

const CELL = 30;
/** Bengaluru and its east around Whitefield: the middle, and the kilometres to where it begins and ends to thin out */
const CITY = [{ at: project({ lat: 12.963, lng: 77.6 }), from: 9.5, to: 14.5 }, { at: project({ lat: 12.972, lng: 77.728 }), from: 4.5, to: 8 }];
const FIELDS = ['#4f9d49', '#59a54d', '#67ae53', '#7cb558', '#97b95b'];
const BLOCKS = ['#dccfb7', '#d3c5ab', '#e4dac6', '#a9c98b'];
interface Thing { x: number; y: number; kind: Kind; size: number }
const TOWN_THINGS: Kind[] = ['flats', 'house', 'office', 'house', 'house', 'tree'];
const LAND_THINGS: Kind[] = ['palm', 'tree', 'tree', 'palm', 'hut'];
/** Uneven at the edge, the way a city grows */
const cityAt = (x: number, y: number) => CITY.some(({ at, from, to }) => Math.hypot(x - at[0], (y - at[1]) * 1.05) < UNIT * (from + chance(Math.round(x), Math.round(y), 5) * (to - from)));
const byDepth = (one: Thing, other: Thing) => one.y - other.y;
const add = (list: Thing[], x: number, y: number, kinds: Kind[], seed: number, size: number) =>
  list.push({ x, y, kind: kinds[Math.floor(chance(x, y, seed) * kinds.length)], size: size * (0.85 + chance(x, y, seed + 1) * 0.35) });

/** Keeps the ground free where the buildings of a board stand */
const groundOf = (board: Board, routes: Route[]) => {
  const taken = routes.flatMap((route) => route.stops.flatMap((stop, i) => {
    const offset = stop[board.kind];
    if (!offset) return [];
    const zoom = Math.exp((i > HUB ? cityView : farmView)(board, route).zoom);
    return [{ x: route.at[i][0] + offset[0] / zoom, y: route.at[i][1] + (offset[1] + 14 * board.size) / zoom, w: (66 * board.size) / zoom, h: (56 * board.size) / zoom }];
  }));
  return (x: number, y: number) => taken.every((house) => Math.abs(x - house.x) > house.w || Math.abs(y - house.y) > house.h);
};

/** Fields, streets and what stands in them, for the part of the country between these edges */
function plant(board: Board, [left, right, top, bottom]: number[]) {
  const free = groundOf(board, ROUTES);
  const fields_ = FIELDS.map(() => '');
  const blocks_ = BLOCKS.map(() => '');
  const far_: Thing[] = [];
  let furrows_ = '';
  const corner = (i: number, j: number): Point => [i * CELL + (chance(i, j, 1) - 0.5) * 17, j * CELL + (chance(i, j, 2) - 0.5) * 17];
  const between = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const text = (point: Point) => point.map((n) => n.toFixed(1)).join(' ');
  const shape = (...points: Point[]) => `M${points.map(text).join('L')}z`;

  for (let j = Math.floor(top / CELL); j < bottom / CELL; j += 1) {
    for (let i = Math.floor(left / CELL); i < right / CELL; i += 1) {
      const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)];
      const [x, y] = between(between(a, c, 0.5), between(b, d, 0.5), 0.5);
      const pick = chance(i, j, 3);
      const cut = 0.35 + chance(i, j, 4) * 0.3;
      const inside = CITY.some(({ at, to }) => Math.hypot(x - at[0], y - at[1]) < UNIT * (to + 2));
      if (inside) {
        // Streets: three by three blocks. At the edge of the city some of them are still fields.
        const at = (u: number, v: number) => between(between(a, b, u), between(d, c, u), v);
        const cuts = [0, 0.33 + (cut - 0.5) * 0.3, 0.67 + (pick - 0.5) * 0.12, 1];
        for (let v = 0; v < 3; v += 1) {
          for (let u = 0; u < 3; u += 1) {
            const block = shape(at(cuts[u], cuts[v]), at(cuts[u + 1], cuts[v]), at(cuts[u + 1], cuts[v + 1]), at(cuts[u], cuts[v + 1]));
            const hue = chance(i * 3 + u, j * 3 + v, 6);
            if (cityAt(...at((cuts[u] + cuts[u + 1]) / 2, (cuts[v] + cuts[v + 1]) / 2))) blocks_[hue > 0.93 ? 3 : Math.floor((hue / 0.93) * 3)] += block;
            else fields_[Math.floor(hue * FIELDS.length)] += block;
          }
        }
      } else {
        const [ab, dc] = [between(a, b, cut), between(d, c, cut)];
        fields_[Math.floor(pick * 4.4)] += shape(a, ab, dc, d);
        fields_[Math.floor(chance(i, j, 7) * FIELDS.length)] += shape(ab, b, c, dc);
        if (pick > 0.45) for (let row = 0.12; row < 0.95; row += 0.12) furrows_ += `M${text(between(a, d, row))}L${text(between(ab, dc, row))}`;
        if (pick < 0.3) for (let row = 0.12; row < 0.95; row += 0.12) furrows_ += `M${text(between(ab, b, row))}L${text(between(dc, c, row))}`;
      }
      const [tx, ty] = [x + (chance(i, j, 11) - 0.5) * 14, y + (chance(i, j, 12) - 0.5) * 14];
      const city = cityAt(tx, ty);
      if (chance(i, j, 13) < (city ? 0.8 : 0.26) && toRoad(tx, ty) > (city ? 7 : 9) && !inLake(tx, ty) && !inLake(tx, ty - 6) && free(tx, ty)) add(far_, tx, ty, city ? TOWN_THINGS : LAND_THINGS, 14, 1);
    }
  }
  return { fields: fields_, furrows: furrows_, blocks: blocks_, far: far_.sort(byDepth) };
}

/** More to see close to the stops of a trip, where the board zooms in: around its farms and around its kitchens */
function plantClose(board: Board, route: Route, far: Thing[]) {
  const free = groundOf(board, [route]);
  return [route.at.slice(0, HUB + 1), route.at.slice(HUB + 1)].map((group, city) => {
    const things: Thing[] = [];
    if (city && board.kind === 'narrow') return things; // a phone has no room for more houses
    const [xs, ys] = [group.map(([x]) => x), group.map(([, y]) => y)];
    const [left, right, top, bottom] = [Math.min(...xs) - 95, Math.max(...xs) + 95, Math.min(...ys) - 45, Math.max(...ys) + 45];
    const around = far.filter(({ x, y }) => x > left - 10 && x < right + 10 && y > top - 10 && y < bottom + 10);
    const gap = city ? 9.5 : 11;
    for (let y = top; y < bottom; y += gap) {
      for (let x = left; x < right; x += gap) {
        const [tx, ty] = [x + (chance(x, y, 21) - 0.5) * 8, y + (chance(x, y, 22) - 0.5) * 7];
        const distance = toRoad(tx, ty);
        const wanted = city ? 0.6 : distance < 9 ? 0.5 : 0.2;
        if (chance(x, y, 23) > wanted || distance < 6 || inLake(tx, ty) || inLake(tx, ty - 5) || !free(tx, ty)) continue;
        if (around.some((thing) => Math.abs(thing.x - tx) < 6 && Math.abs(thing.y - ty) < 7)) continue;
        add(things, tx, ty, city && cityAt(tx, ty) ? TOWN_THINGS : LAND_THINGS.slice(0, 4), 24, 0.9);
      }
    }
    return things.sort(byDepth);
  });
}

/* ---- Painting ---- */

export interface Scene {
  view: View;
  /** 0 when all roads are seen, 1 on the highway */
  near: number;
  /** 0 on the highway, 1 close to the stops */
  close: number;
  night: number;
  dawn: number;
  /** Roads with a yellow line, and how much of each has been driven */
  driven: { route: Route; share: number }[];
}
type Layer = 'all' | 'highway' | 'farms' | 'city';
interface Picture { image: HTMLCanvasElement; left: number; top: number; width: number; height: number }
const LAYERS: Layer[] = ['all', 'highway', 'farms', 'city'];
const idle = (work: () => void) => (window.requestIdleCallback ? window.requestIdleCallback(work, { timeout: 400 }) : window.setTimeout(work, 60));

const paper = (width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const image = document.createElement('canvas');
  [image.width, image.height] = [Math.ceil(width), Math.ceil(height)];
  return [image, image.getContext('2d')!];
};
/** Room around a thing's foot in its own small picture */
const SPRITE = { left: 22, top: 42, width: 48, height: 50 };

/**
 * Paints the country under the route board. Fields, lakes and trees are painted once into pictures: one of everything, and
 * sharper ones of the places a trip comes through. A frame only moves those pictures, so it stays smooth on slow phones.
 */
export function createCountry(canvas: HTMLCanvasElement, board: Board) {
  const context = canvas.getContext('2d')!;
  const phone = board.kind === 'narrow';
  /** What a view shows, and some more on every side */
  const around = (views: View[], more: number) => {
    const sides = views.map(({ x, y, zoom }) => {
      const [w, h] = [(board.w / Math.exp(zoom) / 2) * more, (board.h / Math.exp(zoom) / 2) * more];
      return [x - w, x + w, y - h, y + h];
    });
    return [0, 1, 2, 3].map((side) => Math[side % 2 ? 'max' : 'min'](...sides.map((edge) => edge[side])));
  };
  const world = around([allView(board)], 1.2);
  const land = plant(board, world);
  const lake = new Path2D(LAKE_PATH);
  const ways = new Map(ROUTES.map((route) => [route, new Path2D(pathOf(route.road))]));
  const network = new Path2D(ROUTES.map(({ road }) => pathOf(road)).join(''));
  const [fieldPaths, blockPaths] = [land.fields, land.blocks].map((group) => group.map((d) => new Path2D(d)));
  const furrowPath = new Path2D(land.furrows);
  let pixels = 0; // of the canvas for one unit of the board
  let route = ROUTES[0];
  let pictures: Partial<Record<Layer, Picture>> = {};
  let closeThings: Thing[][] = [[], []];
  let sprites = {} as Record<Kind, HTMLCanvasElement>;
  /** Counts the preparations, so that a picture for an earlier trip is not painted any more */
  let turn = 0;
  let last: Scene | null = null;
  /** The yellow of the chosen paint. Asking the page for it is slow, so it is only looked up now and then. */
  let yellow = '';
  let frames = 0;

  const paint = ([left, right, top, bottom]: number[], scale: number, furrows: boolean): Picture => {
    const [width, height] = [right - left, bottom - top];
    const [image, c] = paper(width * scale, height * scale);
    c.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
    c.lineJoin = 'round';
    c.fillStyle = '#559f4a';
    c.fillRect(left, top, width, height);
    const shapes = (paths: Path2D[], colours: string[], edge: string, line: number) => {
      c.strokeStyle = edge;
      c.lineWidth = line;
      paths.forEach((path, i) => {
        c.fillStyle = colours[i];
        c.fill(path);
        c.stroke(path);
      });
    };
    shapes(fieldPaths, FIELDS, '#458b44', 0.6);
    if (furrows) {
      c.strokeStyle = 'rgb(44 106 48 / .2)';
      c.lineWidth = 0.9;
      c.stroke(furrowPath);
    }
    shapes(blockPaths, BLOCKS, '#f6f0e3', 0.9);
    shapes([lake], ['#3f97c9'], '#e9dfb4', 1.2);
    return { image, left, top, width, height };
  };

  /** Paints the pictures for a trip, one at a time in quiet moments. Until one is there, the larger picture under it is shown. */
  const prepare = (next: Route) => {
    route = next;
    turn += 1;
    const mine = turn;
    pictures = { all: pictures.all };
    const [farms, city] = [farmView(board, next), cityView(board, next)];
    const highway = next.km.slice(HUB, HUB + 2).map((km) => highwayView(board, next, km));
    const jobs = [
      () => { closeThings = plantClose(board, next, land.far); },
      () => { pictures.farms = paint(around([farms], 1.2), Math.exp(farms.zoom) * pixels, true); },
      () => { pictures.highway = paint(around(highway, 1.06), Math.exp(highway[0].zoom) * pixels, false); },
      () => { pictures.city = paint(around([city], 1.2), Math.exp(city.zoom) * pixels, true); },
    ];
    closeThings = [[], []];
    const work = () => {
      if (mine !== turn) return;
      jobs.shift()!();
      if (last) draw(last);
      if (jobs.length) idle(work);
    };
    idle(work);
  };

  /** Paints everything again when the board has another size on the screen. Not for every frame: asking for the size is slow. */
  const resize = () => {
    const width = Math.round(canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1));
    if (!width || canvas.width === width && pictures.all) return;
    pixels = width / board.w;
    [canvas.width, canvas.height] = [width, Math.round(board.h * pixels)];
    pictures = { all: paint(world, Math.exp(allView(board).zoom) * pixels * 1.15, false) };
    const scale = 1.5 * pixels;
    sprites = Object.fromEntries(Object.entries(SPRITES).map(([kind, parts]) => {
      const [image, c] = paper(SPRITE.width * scale, SPRITE.height * scale);
      c.setTransform(scale, 0, 0, scale, SPRITE.left * scale, SPRITE.top * scale);
      parts.forEach(([fill, d]) => {
        c.fillStyle = fill;
        c.fill(new Path2D(d));
      });
      return [kind, image];
    })) as Record<Kind, HTMLCanvasElement>;
    prepare(route);
  };

  function draw(scene: Scene) {
    last = scene;
    if (!pictures.all) return;
    const { view, near, close, night, dawn, driven } = scene;
    const size = Math.exp(view.zoom);
    const [x, y] = [board.w / 2 - view.x * size, board.h / 2 - view.y * size];
    context.setTransform(size * pixels, 0, 0, size * pixels, x * pixels, y * pixels);
    // Each sharper picture comes in while zooming
    const strength: Record<Layer, number> = { all: 1, highway: smooth((near - 0.3) / 0.6), farms: smooth((close - 0.3) / 0.45), city: smooth((close - 0.3) / 0.45) };
    LAYERS.forEach((layer) => {
      const picture = pictures[layer];
      if (!picture || !strength[layer]) return;
      const { image, left, top, width, height } = picture;
      if (left * size + x > board.w || (left + width) * size + x < 0 || top * size + y > board.h || (top + height) * size + y < 0) return;
      context.globalAlpha = strength[layer];
      context.drawImage(image, left, top, width, height);
    });
    context.globalAlpha = 1;

    const wide = (4.5 + near * 3.5 + close * 9) * (phone ? 1.15 : 1);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    ([['#f7f1e1', wide + 3 + near * 2], ['#3b3b40', wide]] as const).forEach(([colour, width]) => {
      context.strokeStyle = colour;
      context.lineWidth = width / size;
      context.stroke(network);
    });
    if (frames % 30 === 0) yellow = `rgb(${getComputedStyle(canvas).getPropertyValue('--sign-400')})`;
    frames += 1;
    driven.forEach(({ route: road, share: part }) => {
      if (part < 0.0003) return;
      context.strokeStyle = yellow;
      context.lineWidth = (wide - 1.5 - near * 1.5) / size;
      context.setLineDash([part * road.length, 1e5]);
      context.stroke(ways.get(road)!);
    });
    if (close > 0.5) {
      context.globalAlpha = smooth((close - 0.5) * 2.5);
      context.strokeStyle = '#fff';
      context.lineCap = 'butt';
      context.lineWidth = 1.6 / size;
      context.setLineDash([2.2, 2.4]);
      context.stroke(ways.get(route)!);
      context.globalAlpha = 1;
    }
    context.setLineDash([]);

    context.setTransform(pixels, 0, 0, pixels, 0, 0);
    const thing = 0.36 + near * 0.14 + close * (phone ? 0.5 : 0.75);
    const stand = (list: Thing[], grown: number, few = 1) => list.forEach((item, i) => {
      const scale = thing * item.size * (i % 5 < 2 ? grown : grown * few);
      const [px, py] = [item.x * size + x, item.y * size + y];
      if (scale < 0.03 || px < -40 || px > board.w + 40 || py < -10 || py > board.h + 60) return;
      context.drawImage(sprites[item.kind], px - SPRITE.left * scale, py - SPRITE.top * scale, SPRITE.width * scale, SPRITE.height * scale);
    });
    stand(land.far, 1, smooth((near - 0.1) / 0.8)); // from far away most of them are left out
    const grown = smooth((close - 0.35) / 0.4);
    if (grown) closeThings.forEach((group) => stand(group, grown));

    const light = (colour: string, strength: number) => {
      if (strength <= 0) return;
      context.globalAlpha = strength;
      context.fillStyle = colour;
      context.fillRect(0, 0, board.w, board.h);
      context.globalAlpha = 1;
    };
    light('#ff9d4d', dawn * 0.22);
    light('#0a1140', night * 0.56);
  }

  resize();
  return { draw, resize, prepare };
}
