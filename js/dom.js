const SVG_NS = 'http://www.w3.org/2000/svg';
const SAFE_HREF = /^(https:|mailto:|tel:|#)/i;

const append = (el, children) => {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
};

const applyProps = (el, props) => {
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'innerHTML' || key === 'outerHTML') throw new Error('h() never sets HTML');
    if (key === 'class') el.setAttribute('class', value);
    else if (key === 'on') for (const [ev, fn] of Object.entries(value)) el.addEventListener(ev, fn);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style') {
      for (const [prop, v] of Object.entries(value)) {
        if (prop.startsWith('--')) el.style.setProperty(prop, v);
        else el.style[prop] = v;
      }
    }
    else if (key === 'href') {
      if (SAFE_HREF.test(String(value))) el.setAttribute('href', value);
    } else if (key in el && !(el instanceof SVGElement)) el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
};

export const h = (tag, props, ...children) => {
  const el = document.createElement(tag);
  applyProps(el, props);
  append(el, children);
  return el;
};

export const svg = (tag, attrs, ...children) => {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  append(el, children);
  return el;
};

// Appends children like h() does: skips null, undefined and false, so `cond && el` never prints "false".
export const add = (el, ...children) => {
  append(el, children);
  return el;
};

export const clear = (el) => {
  while (el.firstChild) el.firstChild.remove();
  return el;
};

export const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// Scrolls a section into view from a rail link, without animation for people who turned motion off.
export const jumpTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
