/* =====================================================================
   GOALS — the year
   =====================================================================
   Every goal of a period on one scale of time. The list is the chart:
   the months at the top belong to every line underneath. Other periods
   open the same way, without changing which one you live in.
   ===================================================================== */

import { state, activePeriod, goalsOf, byId } from "../store.js";
import { periodProgress } from "../progress.js";
import { pageHead, empty, lane, periodFacts } from "../cards.js";
import { editPeriod, editGoal, monthsBetween } from "../forms.js";
import { esc, on, formatDate, monthEnd, monthOf, todayISO, monthName, pluralise } from "../util.js";
import { icon } from "../icons.js";

const chosen = id => (id && byId("periods", id)) || activePeriod();

export const title = ([id] = []) => chosen(id)?.title || "Year";

export function html([id] = []) {
  const period = chosen(id);
  if (!period) {
    return pageHead({ title: "Year" }) + empty("No period yet.",
      "A period is a stretch of time you are working towards: a year, a quarter, a summer.",
      `<button class="btn btn--main" data-do="new-period">Create a period</button>`);
  }

  const active = activePeriod();
  const goals = goalsOf(period.id);
  const others = state.periods.filter(other => other.id !== period.id);

  return `
    ${pageHead({
      title: period.title,
      back: period.id !== active?.id ? { href: "#/goals", label: active.title } : null,
      tools: `<button class="tool" data-do="edit-period" aria-label="Edit this period">${icon("edit", { size: 21 })}</button>
              <button class="tool" data-do="new-goal" aria-label="Add a goal">${icon("plus", { size: 24 })}</button>`,
      lede: period.description || "",
      facts: periodFacts(periodProgress(period)),
    })}

    ${goals.length ? `
      <section class="year flush">
        ${scale(period)}
        ${goals.map(goal => lane(goal)).join("")}
      </section>` : empty("This period has no goals yet.", "Four to six is usually plenty.",
        `<button class="btn btn--main" data-do="new-goal">Add a goal</button>`)}

    <section>
      <div class="section__head">
        <h2 class="h2">Other periods</h2>
        <button class="text-link" data-do="new-period">New period</button>
      </div>
      ${others.length ? `<div class="rows">
        ${others.map(other => `
          <a class="row" href="#/goals/${other.id}">
            <span class="row__main">
              <span class="row__title">${esc(other.title)}</span>
              <span class="row__sub num">${formatDate(other.start, "short")} to ${formatDate(other.end)}</span>
            </span>
            <span class="row__side num">${pluralise(goalsOf(other.id).length, "goal")}</span>
          </a>`).join("")}
      </div>` : `<p class="small">Plan the next one whenever you like. It takes over by itself on the day it starts.</p>`}
    </section>`;
}

/* The months, each as wide as it is long. */
function scale(period) {
  const months = monthsBetween(period.start, period.end);
  const now = monthOf(todayISO());
  const letters = months.length > 6;
  return `
    <div class="year__scale" aria-hidden="true"><div class="year__scale-in">
      ${months.length <= 14 ? months.map(month => `
        <span class="year__month ${month === now ? "is-now" : ""}" style="--days:${Number(monthEnd(month).slice(8))}">
          <span>${monthName(month).slice(0, letters ? 1 : 3)}</span></span>`).join("")
      : `<span class="year__month">${esc(period.title)}</span>`}
    </div></div>`;
}

export function mount(root, [id] = []) {
  const period = chosen(id);
  on(root, "[data-do]", "click", (event, button) => {
    const action = button.dataset.do;
    if (action === "edit-period") editPeriod(period);
    if (action === "new-period") editPeriod(null);
    if (action === "new-goal") editGoal(null, period ? period.id : null);
  });
}
