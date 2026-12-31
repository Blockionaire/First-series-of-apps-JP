/* =====================================================================
   GOALS — shared pieces
   =====================================================================
   The page head, the line a goal runs along, a row of the weekly rhythm
   and a milestone. They appear on several screens and are drawn here
   once, so they look and behave the same everywhere.
   ===================================================================== */

import { state, byId, goalsOf, milestonesOf, save } from "./store.js";
import { esc, formatValue, formatDate, clamp, daysBetween, todayISO, monthOf,
         monthStart, monthEnd, monthWord, toast } from "./util.js";
import { goalProgress, standardWeek } from "./progress.js";
import { icon } from "./icons.js";

/* --------------------------- The page head -------------------------- */
export function pageHead({ title, back = null, tools = "", lede = "", facts = "", goal = false }) {
  const right = tools || (back ? "" : `
    <a class="tool" href="#/search" aria-label="Search">${icon("search", { size: 22 })}</a>
    <a class="tool" href="#/settings" aria-label="Settings">${icon("settings", { size: 22 })}</a>`);

  /* On a top-level screen the title shares the line with the tools; one
     level down, that line is the way back. */
  return `
    <header class="head">
      ${back ? `
        <div class="head__bar">
          <a class="back" href="${back.href}">${icon("back", { size: 19 })}<span>${esc(back.label)}</span></a>
          <div class="head__tools">${right}</div>
        </div>
        <h1 class="h1 ${goal ? "h1--goal" : ""}">${esc(title)}</h1>` : `
        <div class="head__bar">
          <h1 class="h1">${esc(title)}</h1>
          <div class="head__tools ${tools ? "" : "head__tools--global"}">${right}</div>
        </div>`}
      ${lede ? `<p class="lede">${esc(lede)}</p>` : ""}
      ${facts ? `<div class="facts num">${facts}</div>` : ""}
    </header>`;
}

export const empty = (title, line = "", action = "") =>
  `<div class="empty"><b>${esc(title)}</b>${line ? `<p>${esc(line)}</p>` : ""}${action}</div>`;

/* ------------------------------ A goal ------------------------------ */

/* Six colours, handed out in order. A goal is always named as well; the
   colour only helps the eye find it again. */
export function toneOf(goal) {
  if (!goal) return "";
  const index = goalsOf(goal.periodId).findIndex(other => other.id === goal.id);
  return `--tone:var(--g${Math.max(0, index) % 6})`;
}

export function goalName(goal) {
  if (!goal) return "";
  if (!goal.key) return goal.title;
  /* A name in capitals keeps them; "health" gets one. */
  return goal.key[0].toUpperCase() + goal.key.slice(1);
}

/* "€3,200 of €15,000", "36 of 100". */
export function figure(metric, value) {
  const decimals = metric.decimals ?? null;
  const now = formatValue(value.current, metric.unit, { decimals });
  return `<span class="fig">${esc(now)}${metric.target !== null && metric.target !== undefined
    ? ` <span class="of">of ${esc(formatValue(metric.target, metric.unit))}</span>` : ""}</span>`;
}

/* --------------------------- The year line -------------------------- */
const share = (period, date) =>
  clamp(daysBetween(period.start, date) / Math.max(1, daysBetween(period.start, period.end)), 0, 1) * 100;

const percent = n => `${n.toFixed(2)}%`;

export const isLate = milestone =>
  !milestone.done && Boolean(milestone.month) && milestone.month < monthOf(todayISO());

/* Milestones sit inside their month, spread evenly when they share one. */
export function track(goal) {
  const period = byId("periods", goal.periodId);
  if (!period) return "";
  const today = todayISO();
  const milestones = milestonesOf(goal.id).filter(m => m.month);
  const done = milestones.filter(m => m.done).length;

  const dots = milestones.map(m => {
    const siblings = milestones.filter(other => other.month === m.month);
    const from = share(period, monthStart(m.month)), to = share(period, monthEnd(m.month));
    const at = from + ((siblings.indexOf(m) + 1) / (siblings.length + 1)) * (to - from);
    return `<span class="track__dot ${m.done ? "is-done" : isLate(m) ? "is-late" : ""}" style="left:${percent(at)}"></span>`;
  }).join("");

  const running = today >= period.start && today <= period.end;
  return `
    <div class="track" role="img" aria-label="${done} of ${milestones.length} milestones reached">
      <span class="track__gone" style="width:${percent(today < period.start ? 0 : share(period, today))}"></span>
      ${running ? `<span class="track__now" style="left:${percent(share(period, today))}"></span>` : ""}
      ${dots}
    </div>`;
}

export function lane(goal) {
  const p = goalProgress(goal);
  const right = p.metric && p.value ? figure(p.metric, p.value)
    : p.total ? `<span class="fig">${p.done} <span class="of">of ${p.total}</span></span>` : "";
  const what = p.metric ? p.metric.name : p.total ? "Milestones" : "";

  return `
    <a class="lane" href="#/goal/${goal.id}" style="${toneOf(goal)}">
      <span class="lane__top">
        <span class="lane__name">${esc(goalName(goal))}</span>
        <span class="lane__fig" title="${esc(what)}">${right}</span>
      </span>
      ${track(goal)}
      <span class="lane__next">
        <span>${p.next ? `${esc(p.next.title)}${p.next.month ? `, ${esc(monthWord(p.next.month))}` : ""}`
          : p.total ? "Every milestone reached" : esc(goal.title)}</span>
        <span>${esc(what)}</span>
      </span>
    </a>`;
}

/* -------------------------- Weekly rhythm --------------------------- */
const round = value => Math.round(value * 10) / 10;

export function rhythmCount(s) {
  if (s.standard.unit === "tags") return `${s.done} of ${s.target}`;
  const { min, max } = s.standard;
  const goal = max && max !== min ? `${min}–${max}` : min;
  const unit = s.standard.unit === "hours" ? " hours" : s.standard.unit === "days" ? " days" : "";
  return `${round(s.done)} of ${goal}${unit}`;
}

/* `tools` is what sits at the end of the row: the plus on Today, plus and
   pencil on the goal itself, nothing at all in a review. */
export function rhythmRow(standard, { week, tools = "", owner = null } = {}) {
  const s = standardWeek(standard, week);
  const goal = owner || byId("goals", standard.goalId);
  const top = Math.max(s.target, standard.max || 0);

  const marks = top <= 10 && standard.unit !== "hours"
    ? `<span class="pips" aria-hidden="true">${Array.from({ length: Math.max(top, 1) }, (_, i) =>
        `<i class="pip ${i >= s.target ? "is-extra" : ""} ${i < s.done ? "is-on" : ""}"></i>`).join("")}</span>`
    : `<span class="meter" style="display:block" aria-hidden="true"><span style="width:${Math.round(s.fraction * 100)}%"></span></span>`;

  return `
    <div class="row" style="${toneOf(goal)}">
      <div class="row__main">
        <span class="row__title">${esc(standard.title)}</span>
        ${marks}
      </div>
      <span class="row__side num ${s.met ? "is-good" : ""}">${s.met ? "Done, " : ""}${rhythmCount(s)}</span>
      ${tools}
    </div>`;
}

/* ---------------------------- A milestone --------------------------- */
export function milestoneRow(milestone, { withGoal = false, edit = false, withMonth = withGoal } = {}) {
  const goal = byId("goals", milestone.goalId);
  const late = isLate(milestone);
  const sub = [
    withGoal ? esc(goalName(goal)) : "",
    withMonth && milestone.month
      ? `<span class="${late ? "row__late" : ""}">${late ? "was due in " : ""}${esc(monthWord(milestone.month))}</span>` : "",
  ].filter(Boolean).join(", ");

  return `
    <div class="row ${milestone.done ? "is-done" : ""}" style="${toneOf(goal)}">
      <input class="tick" type="checkbox" data-tick-milestone="${milestone.id}" ${milestone.done ? "checked" : ""}
             aria-label="${esc(milestone.title)}">
      ${withGoal ? `<a class="row__main" href="#/goal/${milestone.goalId}/milestones">` : `<div class="row__main">`}
        <span class="row__title">${esc(milestone.title)}</span>
        ${sub ? `<span class="row__sub">${sub}</span>` : ""}
      ${withGoal ? "</a>" : "</div>"}
      ${edit ? `<button class="tool" data-edit-milestone="${milestone.id}" aria-label="Edit ${esc(milestone.title)}">${icon("edit")}</button>` : ""}
    </div>`;
}

export function hookMilestones(root) {
  root.addEventListener("change", async event => {
    const box = event.target.closest("[data-tick-milestone]");
    const milestone = box && byId("milestones", box.dataset.tickMilestone);
    if (!milestone) return;
    await save("milestones", { ...milestone, done: box.checked, doneAt: box.checked ? todayISO() : null });
    if (box.checked) toast("Milestone reached");
  });
}

/* The nearest things to reach, late ones first. */
export const upcoming = (period, limit = 4) =>
  state.milestones
    .filter(m => !m.done && m.month && byId("goals", m.goalId)?.periodId === period.id)
    .slice(0, limit);

/* ---------------------------- The period ---------------------------- */
export function periodFacts(p) {
  if (!p.started) {
    const days = daysBetween(todayISO(), p.period.start);
    return `<span>Starts <b>${days === 1 ? "tomorrow" : `in ${days} days`}</b></span>
      <span>${formatDate(p.period.start, "short")} to ${formatDate(p.period.end)}</span>`;
  }
  if (p.ended) return `<span>Ended ${formatDate(p.period.end, "long")}</span>`;
  return `<span><b>${p.left}</b> ${p.left === 1 ? "day" : "days"} left</span><span>Week <b>${Math.floor(p.gone / 7) + 1}</b> of ${Math.ceil((p.total + 1) / 7)}</span>`;
}
