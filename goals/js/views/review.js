/* =====================================================================
   GOALS — one review
   =====================================================================
   The questions come first: they are the reason to be here. What you
   need to answer them is right underneath. Answers are kept; figures are
   worked out again every time, so correcting an old log corrects the
   review too.
   ===================================================================== */

import { save, periodFor } from "../store.js";
import { weekSummary, monthSummary } from "../progress.js";
import { swipeArea } from "../gestures.js";
import { pageHead, empty, rhythmRow, milestoneRow, hookMilestones, goalName, toneOf } from "../cards.js";
import { $$, esc, on, formatSpan, formatDate, formatDuration, formatValue, monthName, pluralise,
         weekStart, weekEnd, monthEnd, monthOf, toast, todayISO, addDays } from "../util.js";
import { entryList, hookEntryList } from "../log.js";
import { icon } from "../icons.js";

const QUESTIONS = {
  week: [
    { id: "well", prompt: "What went well?" },
    { id: "improve", prompt: "What needs to be better?" },
    { id: "next", prompt: "What matters next week?" },
  ],
  month: [
    { id: "worked", prompt: "What worked?" },
    { id: "failed", prompt: "What did not work?" },
    { id: "change", prompt: "What changes next month?" },
  ],
};

const parse = ([kind, key]) => kind === "month"
  ? { kind, key: monthOf(key || todayISO()) }
  : { kind: "week", key: weekStart(key || todayISO()) };

export const title = params => {
  const { kind, key } = parse(params);
  return kind === "month" ? monthName(key) : `Week of ${formatDate(key, "short")}`;
};

const beside = (kind, key, by) => {
  if (kind === "week") return addDays(key, by * 7);
  const [year, month] = key.split("-").map(Number);
  const date = new Date(year, month - 1 + by, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};

const inFuture = (kind, key) => (kind === "week" ? key : `${key}-01`) > todayISO();

export function html(params) {
  const { kind, key } = parse(params);
  const isMonth = kind === "month";
  const s = isMonth ? monthSummary(key) : weekSummary(key);
  const next = beside(kind, key, 1);
  const name = isMonth ? "month" : "week";

  return `
    ${pageHead({
      title: isMonth ? monthName(key) : formatSpan(key, weekEnd(key)),
      goal: !isMonth,
      back: { href: "#/reviews", label: "Review" },
      tools: `
        <a class="tool" href="#/review/${kind}/${beside(kind, key, -1)}" aria-label="Previous ${name}">${icon("back", { size: 21 })}</a>
        ${inFuture(kind, next) ? "" : `<a class="tool" href="#/review/${kind}/${next}" aria-label="Next ${name}">${icon("arrow", { size: 21 })}</a>`}`,
      facts: `
        ${!isMonth && s.standards ? `<span><b>${s.met}</b> of ${s.standards} rhythms kept</span>` : ""}
        <span><b>${s.entries.length}</b> ${s.entries.length === 1 ? "log" : "logs"}</span>
        ${s.learningMinutes ? `<span><b>${formatDuration(s.learningMinutes)}</b> learning</span>` : ""}
        ${s.modulesDone.length ? `<span><b>${s.modulesDone.length}</b> ${s.modulesDone.length === 1 ? "part" : "parts"} finished</span>` : ""}`,
    })}
    ${questions(kind, s.saved)}
    ${isMonth ? monthBody(s) : weekBody(s, key)}`;
}

function questions(kind, saved) {
  const answers = saved?.answers || {};
  return `
    <section>
      ${QUESTIONS[kind].map(question => `
        <label class="field">
          <span class="field__label">${esc(question.prompt)}</span>
          <textarea class="input input--short" data-answer="${question.id}" rows="2">${esc(answers[question.id] || "")}</textarea>
        </label>`).join("")}
      <div class="btns" style="align-items:center">
        <button class="btn btn--main" data-save-review>${saved ? "Save changes" : "Save review"}</button>
        ${saved ? `<span class="small">Saved ${formatDate(saved.date || todayISO(), "short")}</span>` : ""}
      </div>
    </section>`;
}

function weekBody(s, week) {
  const rows = s.perGoal.flatMap(row => row.standards.map(({ standard }) => rhythmRow(standard, { week, owner: row.goal })));
  return `
    ${rows.length ? `
      <section>
        <div class="section__head"><h2 class="h2">Rhythm</h2></div>
        <div class="rows">${rows.join("")}</div>
      </section>` : ""}
    <section>
      <div class="section__head"><h2 class="h2">What you logged</h2></div>
      ${entryList(s.entries, { empty: "Nothing logged this week." })}
    </section>`;
}

function monthBody(s) {
  const active = s.perGoal.filter(row => row.metrics.some(m => m.change) || row.milestones.length || row.entries.length);
  if (!active.length) return empty("No milestones or logs this month.");

  return active.map(row => {
    const started = row.weeks.filter(week => week.standards.length);
    const kept = started.filter(week => week.standards.every(standard => standard.met)).length;
    return `
      <section style="${toneOf(row.goal)}">
        <div class="section__head">
          <h2 class="h2">${esc(goalName(row.goal))}</h2>
          <a class="text-link" href="#/goal/${row.goal.id}">Open</a>
        </div>
        <div class="rows">
          ${row.metrics.filter(m => m.change || m.value).map(m => `
            <div class="row">
              <span class="row__main"><span class="row__title">${esc(m.metric.name)}</span></span>
              <span class="row__side num">${m.change ? `${m.change > 0 ? "up" : "down"} ${esc(formatValue(Math.abs(m.change), m.metric.unit))}, now ` : ""}
                <b class="fig" style="color:var(--ink)">${esc(formatValue(m.value, m.metric.unit, { decimals: m.metric.decimals ?? null }))}</b></span>
            </div>`).join("")}
          ${row.milestones.map(milestone => milestoneRow(milestone)).join("")}
        </div>
        ${started.length ? `<p class="small num" style="margin-top:10px">Full rhythm in ${kept} of ${pluralise(started.length, "week")}</p>` : ""}
      </section>`;
  }).join("");
}

export function mount(root, params) {
  const { kind, key } = parse(params);
  hookEntryList(root);
  hookMilestones(root);

  const step = by => {
    const to = beside(kind, key, by);
    if (!inFuture(kind, to)) location.hash = `#/review/${kind}/${to}`;
  };
  const stopSwipe = swipeArea(root, { onLeft: () => step(1), onRight: () => step(-1) });

  on(root, "[data-save-review]", "click", async () => {
    const answers = {};
    $$("[data-answer]", root).forEach(box => { answers[box.dataset.answer] = box.value.trim(); });
    if (!Object.values(answers).some(Boolean)) return toast("Answer at least one question first", "bad");

    const s = kind === "month" ? monthSummary(key) : weekSummary(key);
    const common = {
      id: s.saved?.id,
      periodId: periodFor(kind === "month" ? monthEnd(key) : weekEnd(key))?.id || null,
      answers, date: todayISO(),
    };
    if (kind === "month") {
      await save("monthly", { ...common, month: key, snapshot: {
        milestones: s.perGoal.reduce((sum, row) => sum + row.milestones.length, 0),
        reached: s.perGoal.reduce((sum, row) => sum + row.hit, 0),
        logged: s.entries.length, learningMinutes: s.learningMinutes } });
    } else {
      await save("weekly", { ...common, weekStart: key, snapshot: {
        met: s.met, standards: s.standards, logged: s.entries.length, learningMinutes: s.learningMinutes } });
    }
    toast("Review saved");
  });

  return () => stopSwipe?.();
}
