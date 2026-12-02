// Leave the normal editable source on screen until a visible picture finishes rendering.
import { WidgetType } from '@codemirror/view';
import { StateEffect } from '@codemirror/state';

const refresh = StateEffect.define();
const cache = new Map();
const pending = new Map();
let runtime;
export let tikzError = null;
let generation = 0;

export function disableTikz() {
  generation++;
  cache.clear();
  pending.clear();
  tikzError = null;
  runtime?.then(module => module.stop(), () => {});
}

export class TikzWidget extends WidgetType {
  constructor(source, setup) {
    super();
    this.source = source;
    this.setup = setup;
    this.key = JSON.stringify([setup, source]);
    this.image = cache.get(this.key);
  }

  eq(other) { return this.key === other.key && this.image === other.image; }
  get ready() { return !!this.image; }
  get failed() { return this.image === null; }

  toDOM(view) {
    if (this.ready) {
      const image = document.createElement('img');
      image.className = 'tv-tikz';
      image.alt = 'TikZ diagram (click to edit source)';
      image.src = this.image;
      image.addEventListener('mousedown', event => {
        event.preventDefault();
        const anchor = Math.min(view.posAtDOM(image) + 1, view.state.doc.length);
        view.dispatch({ selection: { anchor } });
        view.focus();
      });
      image.onload = () => view.requestMeasure();
      return image;
    }
    const marker = document.createElement('span');
    marker.className = 'tv-tikz-marker';
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      this.render(view, marker);
    });
    marker.observer = observer;
    observer.observe(marker);
    return marker;
  }

  async render(view, marker) {
    const active = generation;
    let task = pending.get(this.key);
    if (!task) {
      const boot = window.__TV__;
      runtime ||= import(boot.tikzModule).catch(error => { runtime = null; throw error; });
      task = runtime.then(module => active === generation ? module.render(this.source, this.setup, boot.tikzRoot) : null);
      pending.set(this.key, task);
    }
    let result = null;
    try { result = await task; }
    catch (error) {
      if (generation === active) { tikzError = String(error); console.debug('TikZ preview:', tikzError); }
    }
    if (generation !== active) return;
    pending.delete(this.key);
    if (cache.size >= 32 && !cache.has(this.key)) cache.delete(cache.keys().next().value);
    cache.set(this.key, result);
    if (marker.isConnected) view.dispatch({ effects: refresh.of(null) });
  }

  destroy(dom) { dom.observer?.disconnect(); }
}
