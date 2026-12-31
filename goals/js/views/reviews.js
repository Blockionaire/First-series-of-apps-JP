/* =====================================================================
   GOALS — looking back
   =====================================================================
   Every week and month you have lived through since the first period,
   newest first. Weeks from an earlier period keep that period's goals.
   ===================================================================== */

import { state } from "../store.js";
import { pastWeeks, pastMonths, weekSummary, monthSummary } from "../progress.js";
import { pageHead, empty } from "../cards.js";
import { esc, formatDate, monthName, weekStart, weekEnd, monthOf, todayISO, pluralise } from "../util.js";
import { icon } from "../icons.js";

export const title = () => "Review";

export function html() {
  const weeks = pastWeeks(10), months = pastMonths(12);
  return `
    ${pageHead({ title: "Review", lede: "Three questions a week, three a month. The figures are filled in for you." })}
    ${weeks.length ? `
      <section>
        <div class="section__head"><h2 class="h2">Weeks</h2></div>
        <div class="rows">${weeks.map(weekRow).join("")}</div>
      </section>
      <section>
        <div class="section__head"><h2 class="h2">Months</h2></div>
        <div class="rows">${months.map(monthRow).join("")}</div>
      </section>` : empty("Nothing to look back on yet.", "Your first week appears here as soon as your period starts.")}`;
}

const row = (href, title, sub, saved) => `
  <a class="row" href="${href}">
    <span class="row__main"><span class="row__title num">${esc(title)}</span><span class="row__sub num">${esc(sub)}</span></span>
    ${saved ? `<span class="row__side is-good">${icon("check", { size: 20 })}<span class="visually-hidden">Reviewed</span></span>` : ""}
    ${icon("chevron", { size: 18 })}
  </a>`;

function weekRow(week) {
  const s = weekSummary(week);
  const name = week === weekStart() ? "This week" : `${formatDate(week, "short")} to ${formatDate(weekEnd(week), "short")}`;
  return row(`#/review/week/${week}`, name,
    [s.standards ? `rhythm ${s.met} of ${s.standards}` : "", s.entries.length ? pluralise(s.entries.length, "log") : "nothing logged"].filter(Boolean).join(", "),
    state.weekly.some(r => r.weekStart === week));
}

function monthRow(month) {
  const s = monthSummary(month);
  const all = s.perGoal.reduce((sum, r) => sum + r.milestones.length, 0);
  const hit = s.perGoal.reduce((sum, r) => sum + r.hit, 0);
  return row(`#/review/month/${month}`, month === monthOf(todayISO()) ? "This month" : monthName(month),
    [all ? `${hit} of ${pluralise(all, "milestone")}` : "", s.entries.length ? pluralise(s.entries.length, "log") : "nothing logged"].filter(Boolean).join(", "),
    state.monthly.some(r => r.month === month));
}
