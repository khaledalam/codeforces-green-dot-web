// Rating history as one line, with a pointer and keyboard readout.
const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs, text) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text != null) el.textContent = text;
  return el;
}

export function ratingChart(points) {
  const box = document.createElement('div');
  box.className = 'chart';
  const readout = document.createElement('p');
  readout.className = 'readout';
  const svg = s('svg', { role: 'img', tabindex: 0, 'aria-label': `Rating over ${points.length} contests. Use the arrow keys to read each one.` });
  box.append(readout, svg);
  const H = 190, L = 40, R = 14, T = 12, B = 22;
  let at = points.length - 1;
  let place = () => {};

  const describe = () => {
    const p = points[at];
    const strong = document.createElement('strong');
    strong.textContent = p.rating;
    const change = p.rating - p.old;
    readout.replaceChildren(strong, ` ${change >= 0 ? '+' : '−'}${Math.abs(change)} · ${p.contest} · ${new Date(p.time * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`);
  };

  function draw() {
    const W = box.clientWidth;
    if (!W) return;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.replaceChildren();
    const values = points.map((p) => p.rating);
    const step = Math.max(...values) - Math.min(...values) > 1200 ? 500 : 200;
    const lo = Math.floor(Math.min(...values) / step) * step;
    const hi = Math.max(lo + step, Math.ceil(Math.max(...values) / step) * step);
    const t0 = points[0].time;
    const t1 = Math.max(points.at(-1).time, t0 + 1);
    const x = (t) => (points.length === 1 ? (L + W - R) / 2 : L + ((t - t0) / (t1 - t0)) * (W - L - R));
    const y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
    for (let v = lo; v <= hi; v += step) {
      svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), s('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, v));
    }
    const year = (t) => new Date(t * 1000).getFullYear();
    svg.append(s('text', { x: L, y: H - 4 }, year(t0)));
    if (year(t1) !== year(t0)) svg.append(s('text', { x: W - R, y: H - 4, 'text-anchor': 'end' }, year(t1)));
    svg.append(s('path', { d: points.map((p, i) => `${i ? 'L' : 'M'}${x(p.time).toFixed(1)} ${y(p.rating).toFixed(1)}`).join(''), class: 'series' }));
    const hair = s('line', { y1: T, y2: H - B, class: 'hair' });
    const mark = s('circle', { r: 5, class: 'mark' });
    svg.append(hair, mark);
    place = () => {
      const p = points[at];
      hair.setAttribute('x1', x(p.time)); hair.setAttribute('x2', x(p.time));
      mark.setAttribute('cx', x(p.time)); mark.setAttribute('cy', y(p.rating));
      describe();
    };
    svg.onpointermove = svg.onpointerdown = (e) => {
      const px = e.clientX - svg.getBoundingClientRect().left;
      at = points.reduce((best, p, i) => (Math.abs(x(p.time) - px) < Math.abs(x(points[best].time) - px) ? i : best), 0);
      place();
    };
    place();
  }
  svg.addEventListener('keydown', (e) => {
    const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: points.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    at = Math.min(points.length - 1, Math.max(0, next));
    place();
  });
  new ResizeObserver(draw).observe(box);
  return box;
}
