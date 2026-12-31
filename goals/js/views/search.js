/* =====================================================================
   GOALS — search
   =====================================================================
   One field over goals, milestones, topics, notes, links and anything
   you wrote on a log. Plain matching, accents folded away.
   ===================================================================== */

import { search } from "../store.js";
import { pageHead, empty } from "../cards.js";
import { $, esc, debounce } from "../util.js";

export const title = () => "Search";

export const html = () => `
  ${pageHead({ title: "Search", back: { href: "#/home", label: "Today" } })}
  <div class="flush">
    <label class="visually-hidden" for="q">Search your goals, topics and notes</label>
    <input class="input" id="q" type="search" placeholder="Goals, topics, notes, logs" autocomplete="off" autocapitalize="none" spellcheck="false">
  </div>
  <div id="results" class="flush"></div>`;

export function mount(root) {
  const field = $("#q", root), results = $("#results", root);
  const run = () => {
    const query = field.value.trim();
    if (query.length < 2) { results.innerHTML = ""; return; }
    const hits = search(query);
    results.innerHTML = hits.length ? `<div class="rows">${hits.map(hit => `
      <a class="row" href="${esc(hit.route)}">
        <span class="row__main"><span class="row__title">${esc(hit.title)}</span>
          ${hit.subtitle ? `<span class="row__sub">${esc(hit.subtitle)}</span>` : ""}</span>
        <span class="row__side">${esc(hit.kind)}</span>
      </a>`).join("")}</div>` : empty(`Nothing found for “${query}”.`);
  };
  field.addEventListener("input", debounce(run, 120));
  field.focus({ preventScroll: true });
}
