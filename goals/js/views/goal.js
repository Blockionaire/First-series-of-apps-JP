/* =====================================================================
   GOALS — one goal
   =====================================================================
   Three questions, three tabs: how is it going, what is still to reach,
   and what did I actually do. The line at the top is the same one the
   year shows, so you always know where on it you are.
   ===================================================================== */

import { byId, metricsOf, standardsOf, milestonesOf, entriesFor, notesOf } from "../store.js";
import { metricValue, goalProgress, durationMinutes, weeksIn } from "../progress.js";
import { chartSlot, paintCharts } from "../charts.js";
import { swipeArea, swipeRows } from "../gestures.js";
import { pageHead, empty, track, toneOf, goalName, figure, rhythmRow, milestoneRow, hookMilestones } from "../cards.js";
import { editGoal, editMilestone, editMetric, editStandard, editNote, monthsBetween } from "../forms.js";
import { openLog, logNow, entryList, hookEntryList } from "../log.js";
import { activityType } from "../data/types.js";
import { esc, escLines, on, formatValue, formatDate, formatDuration, monthWord, monthOf, pluralise,
         todayISO, daysBetween, weekStart, weekEnd } from "../util.js";
import { icon } from "../icons.js";

const TABS = [
  { id: "overview", label: "Progress" },
  { id: "milestones", label: "Milestones" },
  { id: "activity", label: "History" },
];

/* An address from before the redesign still arrives somewhere sensible. */
const tabOf = tab => (tab === "reflections" ? "activity" : TABS.some(t => t.id === tab) ? tab : "overview");

export const title = ([id]) => goalName(byId("goals", id)) || "Goal";

export function html([id, asked]) {
  const goal = byId("goals", id);
  if (!goal) return pageHead({ title: "That goal is gone", back: { href: "#/goals", label: "Year" } });

  const tab = tabOf(asked);
  const period = byId("periods", goal.periodId);
  const left = goal.targetDate ? daysBetween(todayISO(), goal.targetDate) : null;

  return `
    ${pageHead({
      title: goal.title,
      goal: true,
      back: { href: `#/goals/${goal.periodId}`, label: period ? period.title : "Year" },
      tools: `<button class="tool" data-do="edit-goal" aria-label="Edit this goal">${icon("edit", { size: 21 })}</button>`,
    })}
    <div class="flush" style="${toneOf(goal)}">
      ${track(goal)}
      <div class="track__ends num">
        <span>${formatDate(period?.start, "short")}</span>
        <span>${goal.targetDate ? `${formatDate(goal.targetDate, "short")}${left > 0 ? `, ${left} days` : ""}` : formatDate(period?.end, "short")}</span>
      </div>
    </div>

    <nav class="tabs" aria-label="Parts of this goal" style="margin-top:22px">
      ${TABS.map(item => `<a class="tab ${tab === item.id ? "is-active" : ""}" href="#/goal/${goal.id}/${item.id}"
        ${tab === item.id ? 'aria-current="page"' : ""}>${item.label}</a>`).join("")}
    </nav>

    <div class="stack" style="${toneOf(goal)};margin-top:22px">
      ${tab === "milestones" ? milestonesTab(goal, period) : tab === "activity" ? historyTab(goal, period) : progressTab(goal)}
    </div>`;
}

/* ----------------------------- Progress ----------------------------- */
function progressTab(goal) {
  const metrics = metricsOf(goal.id);
  const standards = standardsOf(goal.id);

  return `
    ${goal.objective || goal.why ? `
      <div>
        ${goal.objective ? `<p>${escLines(goal.objective)}</p>` : ""}
        ${goal.why ? `<p class="lede" style="margin-top:10px">${escLines(goal.why)}</p>` : ""}
      </div>` : ""}

    <section>
      <div class="section__head">
        <h2 class="h2">Numbers</h2>
        <button class="text-link" data-do="new-metric">Add a number</button>
      </div>
      ${metrics.length ? `<div class="rows">${metrics.map(numberRow).join("")}</div>
        ${headlineChart(goal)}` : empty("Nothing is measured yet.", "Add a number if this goal has one worth watching.")}
    </section>

    <section>
      <div class="section__head">
        <h2 class="h2">Every week</h2>
        <button class="text-link" data-do="new-standard">Add a rhythm</button>
      </div>
      ${standards.length ? `<div class="rows">${standards.map(standard => rhythmRow(standard, {
        tools: `
          <button class="tool" data-edit-standard="${standard.id}" aria-label="Edit ${esc(standard.title)}">${icon("edit")}</button>
          <button class="tool tool--add" data-log="${esc(standard.type)}" aria-label="Log ${esc(standard.title)}">${icon("plus", { size: 24 })}</button>`,
      })).join("")}</div>` : empty("No weekly rhythm.", "Something you keep doing, rather than something you reach once.")}
    </section>`;
}

function numberRow(metric) {
  const v = metricValue(metric);
  const toGo = v.remaining !== null && v.remaining > 0
    ? `${formatValue(v.remaining, metric.unit, { decimals: metric.decimals ?? null })} to go` : v.fraction === 1 ? "Reached" : "";

  return `
    <div class="number">
      <div class="number__top">
        <span class="number__name">${esc(metric.name)}</span>
        <button class="tool" data-edit-metric="${metric.id}" aria-label="Edit ${esc(metric.name)}">${icon("edit")}</button>
        ${metric.type ? `<button class="tool tool--add" data-log="${esc(metric.type)}"
          aria-label="${metric.aggregation === "latest" ? "Update" : "Log"} ${esc(metric.name)}">${icon("plus", { size: 24 })}</button>` : ""}
      </div>
      <div class="number__value">${figure(metric, v)}</div>
      ${v.fraction !== null ? `<div class="meter" role="img" aria-label="${Math.round(v.fraction * 100)}%"><span style="width:${(v.fraction * 100).toFixed(1)}%"></span></div>` : ""}
      <p class="small num" style="margin-top:7px">${[toGo, v.lastDate ? `last log ${formatDate(v.lastDate, "short")}` : "no logs yet"].filter(Boolean).join(", ")}</p>
    </div>`;
}

/* Fewer than two readings have no shape to show yet. */
function headlineChart(goal) {
  const { metric, value } = goalProgress(goal);
  if (!metric || value.series.length < 2) return "";
  return `
    <figure class="figure" style="margin-top:24px">
      <figcaption>${esc(metric.name)} over time</figcaption>
      ${chartSlot("line", value.series, {
        unit: metric.unit, decimals: metric.decimals ?? "", target: metric.target ?? "", height: 200,
        label: `${metric.name} over time`,
      })}
    </figure>`;
}

/* ---------------------------- Milestones ---------------------------- */
function milestonesTab(goal, period) {
  const milestones = milestonesOf(goal.id);
  const months = [...new Set((period ? monthsBetween(period.start, period.end) : [])
    .concat(milestones.map(m => m.month).filter(Boolean)))].sort()
    .filter(month => milestones.some(m => m.month === month));
  const loose = milestones.filter(m => !m.month);

  const group = (name, items) => `
    <section>
      <div class="section__head">
        <h2 class="h2">${esc(name)}</h2>
        <span class="section__side num">${items.filter(m => m.done).length} of ${items.length}</span>
      </div>
      <div class="rows">${items.map(m => milestoneRow(m, { edit: true })).join("")}</div>
    </section>`;

  return `
    ${milestones.length ? "" : empty("No milestones yet.", "The moments that tell you this goal is moving. One every month or two is enough.")}
    ${months.map(month => group(monthWord(month), milestones.filter(m => m.month === month))).join("")}
    ${loose.length ? group("Any time", loose) : ""}
    <button class="btn" data-do="new-milestone">${icon("plus")} Add a milestone</button>`;
}

/* ------------------------------ History ----------------------------- */
function historyTab(goal, period) {
  const entries = entriesFor({ goalId: goal.id });
  const minutes = entries.reduce((sum, entry) => sum + durationMinutes(entry), 0);
  const notes = notesOf("goal", goal.id);

  return `
    ${weekBars(goal, period)}
    <section>
      <div class="section__head">
        <h2 class="h2">Logs</h2>
        <button class="text-link" data-do="log">Log something</button>
      </div>
      ${entries.length ? `<p class="small num" style="margin-bottom:10px">${pluralise(entries.length, "log")}${minutes ? `, ${formatDuration(minutes)} in total` : ""}. Tap one to change it, swipe it aside to delete it.</p>` : ""}
      ${entryList(entries, { empty: "Nothing logged for this goal yet.", swipe: true })}
    </section>

    <section>
      <div class="section__head">
        <h2 class="h2">Notes</h2>
        <button class="text-link" data-do="new-note">Write a note</button>
      </div>
      ${notes.length ? `<div class="rows">${notes.map(noteRow).join("")}</div>`
        : empty("No notes yet.", "Anything worth remembering that is not a number.")}
      ${reflections(entries)}
    </section>`;
}

export const noteRow = note => `
  <button class="note" data-note="${note.id}">
    <span class="row__title">${esc(note.title || formatDate(note.date, "long"))}</span>
    <span class="note__text" style="display:block">${escLines(note.text)}</span>
  </button>`;

/* Answers written with a log. The questions belong to the kind of log. */
function reflections(entries) {
  const list = entries.filter(entry => entry.reflection);
  if (!list.length) return "";
  return `
    <h2 class="h2" style="margin-top:30px">Written while logging</h2>
    ${list.map(entry => {
      const prompts = activityType(entry.type).reflection || [];
      return `
        <article class="note">
          <span class="row__title">${esc(formatDate(entry.date, "long"))}</span>
          ${entry.note ? `<span class="row__sub">${esc(entry.note)}</span>` : ""}
          ${Object.entries(entry.reflection).filter(([, text]) => text && text.trim()).map(([key, text]) => `
            <p class="note__ask">${esc(prompts.find(p => p.id === key)?.prompt || key)}</p>
            <p class="note__text">${escLines(text)}</p>`).join("")}
        </article>`;
    }).join("")}`;
}

function weekBars(goal, period) {
  if (!period) return "";
  const today = todayISO(), thisWeek = weekStart(today);
  const data = weeksIn(period.start, period.end).filter(week => week <= today).slice(-26).map(week => ({
    label: formatDate(week, "short"),
    value: entriesFor({ goalId: goal.id, from: week, to: weekEnd(week) }).length,
    current: week === thisWeek,
  }));
  if (data.length < 2 || !data.some(week => week.value)) return "";
  return `
    <figure class="figure">
      <figcaption>Logs per week</figcaption>
      ${chartSlot("bars", data, { unit: "count", height: 140, label: "Logs per week" })}
    </figure>`;
}

/* ----------------------------- Behaviour ---------------------------- */
export function mount(root, [id, asked]) {
  const goal = byId("goals", id);
  if (!goal) return;

  const stopCharts = paintCharts(root);
  hookEntryList(root);
  hookMilestones(root);
  swipeRows(root);

  const index = TABS.findIndex(item => item.id === tabOf(asked));
  const to = i => { if (TABS[i]) location.hash = `#/goal/${goal.id}/${TABS[i].id}`; };
  const stopSwipe = swipeArea(root, { onLeft: () => to(index + 1), onRight: () => to(index - 1) });

  on(root, "[data-do]", "click", (event, button) => {
    const action = button.dataset.do;
    if (action === "log") openLog(null);
    if (action === "new-metric") editMetric(null, goal.id);
    if (action === "new-standard") editStandard(null, goal.id);
    if (action === "new-note") editNote(null, { level: "goal", refId: goal.id, title: goalName(goal) });
    if (action === "edit-goal") editGoal(goal);
    if (action === "new-milestone") editMilestone(null, goal.id, monthOf(todayISO()));
  });

  on(root, "[data-log]", "click", (event, button) => logNow(button.dataset.log));
  on(root, "[data-edit-metric]", "click", (event, button) => editMetric(byId("metrics", button.dataset.editMetric)));
  on(root, "[data-edit-standard]", "click", (event, button) => editStandard(byId("standards", button.dataset.editStandard)));
  on(root, "[data-edit-milestone]", "click", (event, button) => editMilestone(byId("milestones", button.dataset.editMilestone)));
  on(root, "[data-note]", "click", (event, button) =>
    editNote(byId("notes", button.dataset.note), { level: "goal", refId: goal.id, title: goalName(goal) }));

  return () => { stopCharts?.(); stopSwipe?.(); };
}
