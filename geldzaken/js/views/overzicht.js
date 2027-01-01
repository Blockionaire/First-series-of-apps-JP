/* =====================================================================
   GELDZAKEN — overzicht op hoofdlijnen
   =====================================================================
   Het startscherm van de eenvoudige modus. Eén vraag staat centraal:
   er komt geld binnen, waar gaat het heen?

   Bovenaan het inkomen van de maand, daaronder de taart: elk potje een
   stuk, en wat je niet hebt verdeeld blijft grijs. Geen enkele uitgave
   hoeft geboekt te zijn — de hypotheek is gewoon een stuk van de taart,
   want die gaat er toch elke maand af.
   ===================================================================== */

import { esc, geld, procent, maandLabel, maandNu, maandPlus, ring, voortgang } from "../util.js";
import { state, zetInstelling, meld, Sync, Koppeling } from "../store.js";
import { verdeling, POTSOORTEN, maandOverzicht, externeUitgaven,
         externeMaanden, doelenMetStand, heeftSubpotjes, subpotjesVan,
         vermogen, signaalAan } from "../bereken.js";
import { maandkiezer, koppelMaandkiezer, leeg, signaalHtml } from "./onderdelen.js";
import * as Bank from "../bank.js";
import { ga } from "../app.js";

/* Welke schijf van de taart is aangetikt. Leeg betekent: geen. Blijft
   staan zolang je op dit scherm bent, en gaat weg als je van maand
   wisselt — dan slaat de selectie nergens meer op. */
let gekozen = null;

export function opBinnenkomst() { gekozen = null; }

export const titel = () => state.instellingen.huisNaam || "Geldzaken";
export const ondertitel = () => maandLabel(state.maand);

export function kopActies() {
  const s = Sync.sync;
  const stip = s.fout ? "fout" : s.bezig ? "bezig" : s.status === "actief" && s.verbonden ? "aan" : "";
  return `
    <a class="icoonknop" href="#/vragen" aria-label="Vragen over je geld">💬</a>
    <button class="icoonknop ${state.instellingen.privacy ? "icoonknop--actief" : ""}"
            data-privacy aria-label="Bedragen verbergen">${state.instellingen.privacy ? "🙈" : "👁️"}</button>
    <a class="icoonknop" href="#/instellingen" aria-label="Instellingen">⚙️</a>
    ${s.aan ? `<span class="syncstip syncstip--${stip}"></span>` : ""}`;
}

/* ---------------------------------------------------------------
   Tekenen
   --------------------------------------------------------------- */
export function html() {
  const v = verdeling(state, state.maand);

  /* Is er überhaupt al iets ingesteld? Dat is iets anders dan of déze
     maand gevuld is: blader je terug naar een maand van vóór je begon,
     dan is die leeg terwijl de app allang is ingericht. Zonder dit
     onderscheid kwam je in zo'n lege maand op het uitlegscherm terecht
     — en dat had geen maandkiezer, dus je kwam er ook niet meer weg. */
  const ingericht = state.terugkerend.some(p => p.soort === "inkomst") || state.potjes.length > 0;
  const kiezer = `
    <div style="display:flex;justify-content:center;margin-bottom:14px">
      ${maandkiezer(state.maand, { maxMaand: maandPlus(maandNu(), 12) })}
    </div>`;

  /* Vraagt je bank om aandacht, dan hoort dat bovenaan — en boven elke
     afslag hieronder. Ook op een lege maand of een scherm dat nog
     uitlegt hoe de app werkt: dat jij nog niets hebt ingericht zegt
     niets over wat er bij je bank klaarstaat. */
  const bankbericht = signaalAan(state, "bank") ? Bank.signaal() : null;
  const berichten = [Sync.signaal(), bankbericht].filter(Boolean);
  const bericht = berichten.length
    ? `<div style="margin-bottom:14px">${berichten.map(signaalHtml).join("")}</div>` : "";

  if (!ingericht) return kiezer + bericht + welkom();
  if (!v.inkomen && !v.posten.length) return kiezer + bericht + legeMaand();

  return `
    ${kiezer}
    ${bericht}

    ${inkomenBlok(v)}
    ${taart(v)}
    ${samenvatting(v)}
    ${boodschappenBlok()}
    ${potjesBlok(v)}
    ${spaarBlok(v)}
    ${doelenBlok()}
    ${losseInkomsten()}
    ${meerBlok()}
  `;
}

/* Een maand van vóór je begon. Geen uitleg over hoe de app werkt — die
   ken je dan al — maar wel een weg terug. */
function legeMaand() {
  return `
    ${leeg({
      icoon: "📭",
      titel: `Niets in ${maandLabel(state.maand)}`,
      tekst: "In deze maand stond er nog geen inkomen of potje ingesteld.",
    })}
    <button class="knop knop--primair knop--breed" data-nu>Terug naar deze maand</button>`;
}

/* ------------------------------ Welkom ------------------------------ */
function welkom() {
  return `
    ${leeg({
      icoon: "🥧",
      titel: "Zo werkt het",
      tekst: "Zet eerst je inkomen erin. Daarna verdeel je dat over potjes: hypotheek, boodschappen, vakantie. De taart laat dan zien waar je geld heen gaat.",
    })}
    <div class="knoprij knoprij--gelijk">
      <a class="knop knop--primair" href="#/inkomen">Inkomen instellen</a>
      <a class="knop" href="#/verdelen">Potjes maken</a>
    </div>
    ${Sync.sync.beschikbaar && !Sync.sync.aan ? `
      <a class="knop knop--stil knop--breed" href="#/huishouden" style="margin-top:10px">Ik heb een uitnodiging van een huisgenoot</a>` : ""}`;
}

/* ----------------------------- Inkomen ------------------------------ */
function inkomenBlok(v) {
  const tekort = v.teveel;
  return `
    <section class="hero ${tekort ? "hero--tekort" : ""}">
      <div class="hero__label">Inkomen deze maand</div>
      <div class="hero__bedrag">${geld(v.inkomen)}</div>
      <div class="hero__bij">
        ${!v.inkomen
          ? `Nog geen inkomen ingesteld.`
          : tekort
            ? `Je verdeelt ${geld(-v.over)} méér dan er binnenkomt.`
            : v.volledigVerdeeld
              ? `Helemaal verdeeld. ✓`
              : `${geld(v.over)} nog niet verdeeld.`}
      </div>

      ${v.inkomen > 0 ? `
        <div class="verdeling" role="img" aria-label="Verdeling van je inkomen">
          <span class="verdeling__deel" style="width:${breedte(v.vast, v)};background:var(--sparen)"></span>
          <span class="verdeling__deel" style="width:${breedte(v.vrij, v)};background:var(--potje)"></span>
          <span class="verdeling__deel" style="width:${breedte(v.sparen, v)};background:var(--accent)"></span>
        </div>` : ""}

      <div class="knoprij" style="margin-top:16px">
        <a class="knop knop--klein" href="#/inkomen">Inkomen aanpassen</a>
        <a class="knop knop--klein knop--primair" href="#/verdelen">Verdeling aanpassen</a>
      </div>
    </section>`;
}

const breedte = (deel, v) => `${Math.max(0, Math.min(100, (deel / Math.max(v.inkomen, v.verdeeld, 1)) * 100))}%`;

/* ------------------------------- Taart ------------------------------ */
function taart(v) {
  if (!v.posten.length) {
    return `
      <div class="kaart">
        ${leeg({
          icoon: "🫙",
          titel: "Nog geen potjes",
          tekst: "Verdeel je inkomen over potjes, dan zie je hier waar het heen gaat.",
          knop: { route: "#/verdelen", label: "Potjes maken" },
        })}
      </div>`;
  }

  const posten = v.posten.filter(p => p.bedrag > 0);
  const stukken = posten.map(p => ({ id: p.id, label: `${p.naam}: ${geld(p.bedrag)}`, waarde: p.bedrag, kleur: p.kleur }));
  if (v.over > 0.5) stukken.push({ id: "rest", label: "Nog te verdelen", waarde: v.over, kleur: "var(--rand)" });

  /* Is er een schijf aangetikt, dan vertelt het midden waar je naar
     kijkt. Anders staat er wat er nog te verdelen is. */
  const gekozenPost = gekozen === "rest"
    ? { naam: "Nog te verdelen", bedrag: v.over, icoon: "◻️" }
    : posten.find(p => p.id === gekozen);

  const midden = gekozenPost
    ? `<div>
         <span style="font-size:.95rem">${geld(gekozenPost.bedrag, { compact: true })}</span>
         <small>${esc(gekozenPost.naam)}${v.inkomen > 0 ? ` · ${procent(gekozenPost.bedrag, v.inkomen)}` : ""}</small>
       </div>`
    : `<div>${geld(v.over > 0.5 && v.inkomen > 0 ? v.over : v.verdeeld, { compact: true })}<small>${v.over > 0.5 && v.inkomen > 0 ? "te verdelen" : "verdeeld"}</small></div>`;

  const potje = gekozenPost && gekozen !== "rest" ? state.potjes.find(p => p.id === gekozen) : null;

  return `
    <div class="kaart">
      <div class="taart">
        ${ring(stukken, { grootte: 210, dikte: 30, midden, gekozen, klikbaar: true })}
      </div>

      <ul class="taartlijst">
        ${posten.map(p => `
          <li class="taartlijst__rij ${gekozen === p.id ? "is-gekozen" : ""}" data-schijf="${esc(p.id)}">
            <span class="legenda__stip" style="background:${esc(p.kleur)}"></span>
            <span class="taartlijst__naam">${esc(p.icoon)} ${esc(p.naam)}</span>
            <span class="taartlijst__deel dof">${v.inkomen > 0 ? procent(p.bedrag, v.inkomen) : ""}</span>
            <span class="taartlijst__bedrag bedrag">${geld(p.bedrag)}</span>
          </li>`).join("")}
        ${v.over > 0.5 ? `
          <li class="taartlijst__rij ${gekozen === "rest" ? "is-gekozen" : ""}" data-schijf="rest">
            <span class="legenda__stip" style="background:var(--rand)"></span>
            <span class="taartlijst__naam dof">Nog te verdelen</span>
            <span class="taartlijst__deel dof">${procent(v.over, v.inkomen)}</span>
            <span class="taartlijst__bedrag bedrag dof">${geld(v.over)}</span>
          </li>` : ""}
      </ul>

      ${potje && heeftSubpotjes(potje) ? `
        <div class="kaart__voet">
          <div class="veld__label">Waaruit ${esc(potje.naam)} bestaat</div>
          ${subpotjesVan(potje).map(d => `
            <div style="display:flex;justify-content:space-between;gap:10px;font-size:.85rem;margin-bottom:5px">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.naam || "Naamloos")}</span>
              <span class="bedrag">${geld(d.bedrag)}</span>
            </div>`).join("")}
        </div>` : ""}

      ${gekozenPost ? `
        <div class="knoprij knoprij--gelijk" style="margin-top:12px">
          ${potje
            ? `<button class="knop knop--klein" data-open-potje="${esc(potje.id)}">${esc(potje.icoon || "🫙")} ${esc(potje.naam)} openen</button>`
            : gekozen === "rest"
              ? `<a class="knop knop--klein knop--primair" href="#/verdelen">Restant verdelen</a>`
              : `<a class="knop knop--klein" href="#/vast">Vaste lasten openen</a>`}
          <button class="knop knop--klein knop--stil" data-schijf="">Loslaten</button>
        </div>` : `
        <div class="veld__hint" style="text-align:center;margin-top:10px">Tik op een schijf om hem eruit te lichten.</div>`}
    </div>`;
}

/* ---------------------------- Samenvatting -------------------------- */
function samenvatting(v) {
  const tegel = (soort, bedrag) => `
    <div class="cijfer">
      <div class="cijfer__waarde" style="color:${POTSOORTEN[soort].kleur}">${geld(bedrag)}</div>
      <div class="cijfer__label">${esc(POTSOORTEN[soort].meervoud)}</div>
      ${v.inkomen > 0 ? `<div class="cijfer__bij dof">${procent(bedrag, v.inkomen)} van je inkomen</div>` : ""}
    </div>`;

  return `
    <div class="cijferrij cijferrij--twee">
      ${tegel("vast", v.vast)}
      ${tegel("vrij", v.vrij)}
      ${tegel("sparen", v.sparen)}
      <div class="cijfer">
        <div class="cijfer__waarde" style="color:${v.over < 0 ? "var(--uitgave)" : "var(--tekst)"}">${geld(v.over)}</div>
        <div class="cijfer__label">${v.over < 0 ? "Te veel verdeeld" : "Nog te verdelen"}</div>
      </div>
    </div>`;
}

/* ------------------------------ Potjes ------------------------------ */
function potjesBlok(v) {
  if (!v.potjes.length) return "";

  const groepen = [
    ["vrij", "Vrij te besteden"],
    ["vast", "Vaste lasten"],
    ["sparen", "Sparen"],
  ];

  return groepen.map(([soort, kop]) => {
    const lijst = v.potjes.filter(p => p.soort === soort);
    if (!lijst.length) return "";
    return `
      <div class="sectiekop">
        <h2>${esc(kop)}</h2>
        <a class="sectiekop__actie" href="#/potjes">Alles</a>
      </div>
      <div class="lijst">
        ${lijst.map(p => potRij(p)).join("")}
      </div>`;
  }).join("");
}

function potRij(p) {
  const s = p.stand;
  const rechts = s.soort === "sparen"
    ? `<span class="rij__bedrag">${geld(s.saldo)}</span><span class="rij__bij">gespaard</span>`
    : s.soort === "vrij"
      ? `<span class="rij__bedrag" style="color:${s.ditOver < 0 ? "var(--uitgave)" : "var(--tekst)"}">${geld(s.ditOver)}</span><span class="rij__bij">nog over</span>`
      : `<span class="rij__bedrag">${geld(p.bedrag)}</span><span class="rij__bij">per maand</span>`;

  return `
    <button class="rij" data-potje="${esc(p.id)}">
      <span class="rij__icoon" style="background:color-mix(in srgb, ${esc(p.kleur)} 20%, var(--vlak-diep))">${esc(p.icoon)}</span>
      <span class="rij__midden">
        <span class="rij__titel">${esc(p.naam)}</span>
        <span class="rij__sub">
          ${geld(p.bedrag)} per maand
          ${s.soort === "vrij" && s.ditUit > 0 ? ` · ${geld(s.ditUit)} uitgegeven` : ""}
          ${s.soort === "sparen" && p.potje.doelBedrag > 0 ? ` · doel ${geld(p.potje.doelBedrag)}` : ""}
        </span>
        ${s.soort === "vrij" && p.bedrag > 0 ? voortgang(s.ditUit, p.bedrag) : ""}
        ${s.soort === "sparen" && p.potje.doelBedrag > 0 ? voortgang(s.saldo, p.potje.doelBedrag, { kleur: p.kleur, waarschuwVanaf: 2 }) : ""}
      </span>
      <span class="rij__rechts">${rechts}</span>
    </button>`;
}

/* -------------------- Uit de boodschappenapp ------------------------ */
/* Wat er in de andere app is afgerekend, live meegelezen. Er komt geen
   boeking bij: dit is een spiegel, geen kopie. */
function boodschappenBlok() {
  const extern = externeUitgaven(state, state.maand);
  if (!extern.aan) return "";

  const k = Koppeling.koppeling;
  const potje = state.potjes.find(p => p.id === extern.potje);
  const budget = Number(potje?.maandelijks) || 0;
  const laatste = extern.bonnen.slice(0, 3);

  return `
    <div class="sectiekop">
      <h2>${esc(Koppeling.appNaam())}</h2>
      <a class="sectiekop__actie" href="${esc(Koppeling.appLink())}" target="_blank" rel="noopener">Open de app</a>
    </div>
    <div class="kaart">
      ${k.fout ? `
        <div class="veld__fout" style="margin:0 0 10px">Meelezen lukt even niet: ${esc(k.fout)}</div>` : ""}

      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px">
        <span>
          <span class="dof" style="font-size:.78rem;font-weight:600">Deze maand afgerekend</span>
          <span style="display:block;font-size:1.6rem;font-weight:700;letter-spacing:-.02em" class="bedrag">${geld(extern.totaal)}</span>
        </span>
        <span class="dof" style="font-size:.8rem">${extern.aantal} ${extern.aantal === 1 ? "bon" : "bonnen"}</span>
      </div>

      ${budget > 0 ? `
        ${voortgang(extern.totaal, budget)}
        <div class="veld__hint" style="margin-top:8px">
          ${extern.totaal > budget
            ? `${geld(extern.totaal - budget)} over het potje ${esc(potje.naam)} heen.`
            : `Nog ${geld(budget - extern.totaal)} over in ${esc(potje.naam)}.`}
        </div>` : `
        <div class="veld__hint" style="margin-top:8px">
          Hang dit aan een potje onder ⚙️ → Koppelingen, dan zie je hier wat er nog over is.
        </div>`}

      ${!extern.aantal && !k.fout ? `
        <div class="veld__hint" style="margin-top:8px">
          ${(() => {
            const eerder = externeMaanden(state).filter(m => m.maand !== state.maand);
            if (eerder.length) return `Deze maand is er nog niets afgerekend. In ${maandLabel(eerder[0].maand)} was dat ${geld(eerder[0].totaal)}.`;
            return k.bezig ? "Even ophalen…" : "Er staan nog geen bonnen in de boodschappenapp.";
          })()}
        </div>` : ""}

      ${laatste.length ? `
        <div class="kaart__voet">
          ${laatste.map(b => `
            <div style="display:flex;justify-content:space-between;gap:10px;font-size:.85rem;margin-bottom:6px">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
                ${esc(Koppeling.bonNaam(b))}
                <span class="dof">· ${esc(b.datum.slice(8, 10))}-${esc(b.datum.slice(5, 7))}</span>
              </span>
              <span class="bedrag">${geld(b.bedrag)}</span>
            </div>`).join("")}
        </div>` : ""}
    </div>`;
}

/* ----------------------------- Gespaard ----------------------------- */
function spaarBlok(v) {
  if (v.gespaard <= 0) return "";
  return `
    <a class="kaart kaart--knop" href="#/potjes"
       style="display:flex;justify-content:space-between;align-items:center;gap:12px;text-decoration:none;color:inherit;margin-top:14px">
      <span>
        <span class="dof" style="font-size:.78rem;font-weight:600">Totaal in je spaarpotjes</span>
        <span style="display:block;font-size:1.5rem;font-weight:700;letter-spacing:-.02em" class="bedrag">${geld(v.gespaard)}</span>
      </span>
      <span class="dof">›</span>
    </a>`;
}

/* ---------------------------- Spaardoelen --------------------------- */
/* Compact gehouden: alleen doelen die nog lopen, hoogstens drie. Voor
   het hele verhaal is er een eigen scherm — dit is een geheugensteun,
   geen tweede lijst. */
function doelenBlok() {
  const doelen = doelenMetStand(state).filter(d => !d.klaar).slice(0, 3);
  if (!doelen.length) return "";

  return `
    <div class="sectiekop">
      <h2>Spaardoelen</h2>
      <a class="sectiekop__actie" href="#/doelen">Alles</a>
    </div>
    <div class="lijst lijst--los">
      ${doelen.map(d => `
        <button class="kaart kaart--knop" data-doel="${esc(d.id)}" style="margin:0">
          <span style="display:flex;justify-content:space-between;gap:10px;align-items:baseline">
            <span style="font-weight:640">${esc(d.icoon)} ${esc(d.naam)}</span>
            <span class="bedrag" style="font-weight:660">${geld(d.huidig)} <span class="dof">/ ${geld(d.doelBedrag)}</span></span>
          </span>
          ${voortgang(d.huidig, d.doelBedrag, { kleur: d.kleur, waarschuwVanaf: 2 })}
          <span class="dof" style="display:block;font-size:.76rem;margin-top:7px">
            ${d.perMaandNodig != null && d.maandenTeGaan > 0
              ? `${geld(d.perMaandNodig)} per maand om het in ${d.maandenTeGaan} maanden te halen`
              : d.verwachtKlaar
                ? `Met dit tempo klaar rond ${maandLabel(d.verwachtKlaar)}`
                : `Nog ${geld(d.teGaan)} te gaan`}
          </span>
        </button>`).join("")}
    </div>`;
}

/* ------------------------- Losse inkomsten -------------------------- */
function losseInkomsten() {
  const o = maandOverzicht(state, state.maand);
  const extra = o.transacties.filter(t => t.soort === "inkomst" && !t.terugkerendId);
  if (!extra.length) return "";

  return `
    <div class="sectiekop"><h2>Extra binnengekomen</h2></div>
    <div class="lijst">
      ${extra.slice(0, 5).map(t => `
        <button class="rij" data-transactie="${esc(t.id)}">
          <span class="rij__icoon">💶</span>
          <span class="rij__midden">
            <span class="rij__titel">${esc(t.omschrijving || "Inkomst")}</span>
            <span class="rij__sub">${esc(t.datum.slice(8, 10))}-${esc(t.datum.slice(5, 7))}</span>
          </span>
          <span class="rij__rechts"><span class="rij__bedrag op">+${geld(t.bedrag)}</span></span>
        </button>`).join("")}
    </div>`;
}

/* ------------------------------- Meer ------------------------------- */
/* Wat er nog meer in de app zit, maar niet op je startscherm hoort.
   Het inlezen van een bankbestand staat er expres bij: je hoeft geen
   uitgaven te boeken, maar het kan wél. */
function meerBlok() {
  const boekingen = state.transacties.length;
  const doelen = state.doelen.length;

  return `
    <div class="sectiekop"><h2>Meer</h2></div>
    <div class="lijst">
      <a class="rij" href="#/importeren">
        <span class="rij__icoon">📥</span>
        <span class="rij__midden">
          <span class="rij__titel">Bankbestand inlezen</span>
          <span class="rij__sub">CSV of CAMT · uitgaven meteen aan een potje hangen</span>
        </span>
        <span class="rij__rechts dof">›</span>
      </a>
      ${boekingen ? `
        <a class="rij" href="#/maand">
          <span class="rij__icoon">📒</span>
          <span class="rij__midden">
            <span class="rij__titel">Alle boekingen</span>
            <span class="rij__sub">${boekingen} ${boekingen === 1 ? "boeking" : "boekingen"} · zoeken en filteren</span>
          </span>
          <span class="rij__rechts dof">›</span>
        </a>` : ""}
      ${doelen ? "" : `
        <a class="rij" href="#/doelen">
          <span class="rij__icoon">🎯</span>
          <span class="rij__midden">
            <span class="rij__titel">Spaardoelen</span>
            <span class="rij__sub">Sparen met een streefbedrag en een datum</span>
          </span>
          <span class="rij__rechts dof">›</span>
        </a>`}
      <a class="rij" href="#/rekeningen">
        <span class="rij__icoon">🏦</span>
        <span class="rij__midden">
          <span class="rij__titel">Rekeningen en vermogen</span>
          <span class="rij__sub">${state.rekeningen.length
            ? `${state.rekeningen.length} ${state.rekeningen.length === 1 ? "rekening" : "rekeningen"} · samen ${geld(vermogen(state))}`
            : "Zet erin wat er nu op je rekeningen staat"}</span>
        </span>
        <span class="rij__rechts dof">›</span>
      </a>
    </div>`;
}

/* ---------------------------------------------------------------
   Koppelen
   --------------------------------------------------------------- */
export function koppel(wortel) {
  koppelMaandkiezer(wortel, stap => {
    state.maand = maandPlus(state.maand, stap);
    gekozen = null;
    meld();
  });

  document.querySelector(".kop [data-privacy]")?.addEventListener("click", () => {
    zetInstelling({ privacy: !state.instellingen.privacy });
  });

  wortel.addEventListener("click", e => {
    if (e.target.closest("[data-nu]")) {
      state.maand = maandNu();
      return meld();
    }

    /* Een schijf of zijn regel aantikken licht hem eruit; nog een keer
       tikken laat hem weer los. */
    const schijf = e.target.closest("[data-schijf]");
    if (schijf) {
      const id = schijf.dataset.schijf;
      gekozen = (!id || gekozen === id) ? null : id;
      return meld();
    }

    const doel = e.target.closest("[data-doel]");
    if (doel) return ga(`#/doelen/${doel.dataset.doel}`);

    const openPotje = e.target.closest("[data-open-potje]");
    if (openPotje) return ga(`#/potjes/${openPotje.dataset.openPotje}`);

    const pot = e.target.closest("[data-potje]");
    if (pot) return ga(`#/potjes/${pot.dataset.potje}`);

    const route = e.target.closest("[data-route]");
    if (route) return ga(route.dataset.route);

    const boeking = e.target.closest("[data-transactie]");
    if (boeking) return ga(`#/boeken/${boeking.dataset.transactie}`);
  });
}
