/* =====================================================================
   GELDZAKEN — potjes
   =====================================================================
   Een potje is een envelop: elke maand gaat er automatisch een bedrag
   in, en als de auto naar de garage moet haal je het er weer uit. Het
   geld staat gewoon op je rekening — het potje is een afspraak met
   jezelf, geen aparte bankrekening.

   Daarom telt een uitgave uit een potje niet mee in de losse uitgaven
   van deze maand: dat geld had je in eerdere maanden al gereserveerd.
   ===================================================================== */

import { esc, geld, maandLabel, maandNu, datumNL, melding, bevestig, dialoog,
         leesBedrag, voortgang, procent } from "../util.js";
import { state, legPotje, legSubpotje, bewaarPotje, wisPotje, zetInstelling, meld } from "../store.js";
import { potjesMetSaldo, potSaldo, POTSOORTEN, potSoort,
         subpotjesVan, heeftSubpotjes, subpotjesTotaal,
         potGeschiedenis, potMaandDetail, rekeningSaldo } from "../bereken.js";
import { transactieLijst, leeg, potKaart } from "./onderdelen.js";
import { POTJE_SUGGESTIES, ICONEN, KLEUREN } from "../data/standaard.js";
import { ga, terug, eisBewerkrecht } from "../app.js";

export const titel = params => params[0]
  ? (state.potjes.find(p => p.id === params[0])?.naam || "Potje")
  : "Potjes";

export const ondertitel = params => params[0] ? "" : "Geld met een bestemming";
export const terugknop = false;

/* Welke maand in de geschiedenis staat open? Alleen iets van het
   scherm, dus het hoort niet in de opslag thuis. */
let openMaand = null;
export function opBinnenkomst() { openMaand = null; }

export function kopActies(params) {
  if (params[0]) return `<button class="icoonknop" data-bewerk-potje aria-label="Potje aanpassen">✏️</button>`;
  return `<button class="icoonknop" data-nieuw aria-label="Nieuw potje">＋</button>`;
}

/* ---------------------------------------------------------------
   Overzicht
   --------------------------------------------------------------- */
export function html(params) {
  if (params[0]) return detail(params[0]);

  const potjes = potjesMetSaldo(state);
  const totaal = potjes.reduce((s, p) => s + p.saldo, 0);
  const perMaand = potjes.filter(p => p.actief !== false).reduce((s, p) => s + (Number(p.maandelijks) || 0), 0);

  if (!potjes.length) return startHulp();

  return `
    <div class="hero" style="margin-bottom:14px">
      <div class="hero__label">In je potjes</div>
      <div class="hero__bedrag">${geld(totaal)}</div>
      <div class="hero__bij">${perMaand > 0 ? `Er gaat ${geld(perMaand)} per maand in.` : "Je vult ze met de hand."}</div>
    </div>

    ${spaarCheck(potjes)}

    <div class="schakelrij" style="margin-bottom:10px">
      <span class="schakelrij__tekst">
        <span class="schakelrij__titel">Automatisch vullen</span>
        <span class="schakelrij__uitleg">Elke maand gaat het ingestelde bedrag vanzelf in elk potje.</span>
      </span>
      <label class="schakelaar">
        <input type="checkbox" data-automatisch ${state.instellingen.potjesAutomatisch !== false ? "checked" : ""}>
        <span class="schakelaar__spoor"></span>
      </label>
    </div>

    <div class="potraster">${potjes.map(potKaart).join("")}</div>

    <div class="knoprij knoprij--gelijk" style="margin-top:16px">
      <a class="knop knop--primair" href="#/verdelen">Bedragen verdelen</a>
      <button class="knop" data-nieuw>Nieuw potje</button>
    </div>

    <div class="sectiekop"><h2>Spaardoelen</h2></div>
    <a class="kaart kaart--knop" href="#/doelen" style="display:flex;justify-content:space-between;align-items:center;text-decoration:none;color:inherit">
      <span>
        <strong>🎯 Naar je spaardoelen</strong>
        <span class="dof" style="display:block;font-size:.8rem;margin-top:2px">Sparen met een streefbedrag en een datum</span>
      </span>
      <span class="dof">›</span>
    </a>`;
}

/* ---------------------------------------------------------------
   Staat het geld van je spaarpotjes er ook echt?
   ---------------------------------------------------------------
   Een spaarpotje is een afspraak met jezelf; je spaarrekening is waar
   het geld werkelijk staat. Tellen je potjes op tot meer dan er staat,
   dan is er iets beloofd dat nog niet is overgemaakt. Staat er juist
   meer, dan is dat geld van niemand — geef het een potje, dan weet je
   waar je voor spaart.
   --------------------------------------------------------------- */
function spaarCheck(potjes) {
  const spaarRekeningen = state.rekeningen.filter(r =>
    (r.soort === "spaar" || r.soort === "beleggen") && r.telMee !== false);
  const spaarPotjes = potjes.filter(p => potSoort(p) === "sparen");
  if (!spaarRekeningen.length || !spaarPotjes.length) return "";

  const opRekening = spaarRekeningen.reduce((s, r) => s + rekeningSaldo(state, r.id), 0);
  const inPotjes = spaarPotjes.reduce((s, p) => s + p.saldo, 0);
  const verschil = Math.round((opRekening - inPotjes) * 100) / 100;
  const klopt = Math.abs(verschil) < 1;

  return `
    <div class="kaart spaarcheck" style="margin-bottom:12px">
      <div class="spaarcheck__rij"><span>Op je ${spaarRekeningen.length === 1 ? "spaarrekening" : "spaarrekeningen"}</span><strong>${geld(opRekening)}</strong></div>
      <div class="spaarcheck__rij"><span>In je spaarpotjes</span><strong>${geld(inPotjes)}</strong></div>
      <div class="spaarcheck__rij spaarcheck__uitkomst ${klopt ? "is-goed" : "is-let-op"}">
        <span>${klopt ? "Klopt ✓" : verschil > 0 ? "Nog in geen potje" : "Nog niet overgemaakt"}</span>
        <strong>${klopt ? "" : geld(Math.abs(verschil))}</strong>
      </div>
      ${klopt ? "" : `<p class="veld__hint" style="margin:6px 0 0">${verschil > 0
        ? "Dit staat op je spaarrekening maar is nog van niemand. Zet het bij een potje als beginbedrag, dan weet je waar je voor spaart."
        : "Je potjes rekenen op meer dan er staat. Maak het verschil over naar je spaarrekening, of verlaag het beginbedrag of het maandbedrag van een potje."}</p>`}
    </div>`;
}

function startHulp() {
  return `
    ${leeg({
      icoon: "🫙",
      titel: "Nog geen potjes",
      tekst: "Potjes zijn enveloppen: elke maand gaat er een bedrag in, zodat een grote uitgave later geen verrassing meer is.",
    })}
    <div class="sectiekop"><h2>Zet er een paar klaar</h2></div>
    <p class="veld__hint" style="margin:-4px 2px 10px">
      Tik aan wat bij je past. De bedragen vul je daarna in één scherm in.
    </p>
    <div class="lijst">
      ${POTJE_SUGGESTIES.map((s, i) => `
        <button class="rij" data-suggestie="${i}">
          <span class="rij__icoon" style="background:color-mix(in srgb, ${s.kleur} 20%, var(--vlak-diep))">${esc(s.icoon)}</span>
          <span class="rij__midden">
            <span class="rij__titel">${esc(s.naam)}</span>
            <span class="rij__sub">${esc(POTSOORTEN[s.soort]?.label || "Sparen")}${s.maandelijks ? ` · voorstel ${geld(s.maandelijks)} per maand` : ""}</span>
          </span>
          <span class="rij__rechts dof">＋</span>
        </button>`).join("")}
    </div>
    <button class="knop knop--rand knop--breed" data-nieuw style="margin-top:14px">Zelf een potje maken</button>`;
}

/* ---------------------------------------------------------------
   Eén potje
   --------------------------------------------------------------- */
function detail(id) {
  const potje = state.potjes.find(p => p.id === id);
  if (!potje) return leeg({ icoon: "🤔", titel: "Dit potje bestaat niet meer" });

  const stand = potSaldo(state, potje);
  const info = POTSOORTEN[stand.soort];
  const mutaties = state.transacties
    .filter(t => t.potje === id)
    .sort((a, b) => b.datum.localeCompare(a.datum));

  /* Wat is hier het getal dat telt? */
  const hoofd = stand.soort === "vast" ? stand.maandbedrag
              : stand.soort === "vrij" ? stand.ditOver
              : stand.saldo;
  const onder = stand.soort === "vast"
    ? "Gaat er elke maand af."
    : stand.soort === "vrij"
      ? `Van ${geld(stand.maandbedrag)} deze maand${stand.ditUit > 0 ? ` · ${geld(stand.ditUit)} uitgegeven` : ""}`
      : stand.maandbedrag > 0
        ? `${geld(stand.maandbedrag)} per maand sinds ${maandLabel(potje.startMaand || maandNu())}`
        : "Dit potje vul je met de hand.";

  return `
    <div class="hero" style="margin-bottom:14px">
      <div class="hero__label">${esc(potje.icoon)} ${esc(potje.naam)} · ${esc(info.label.toLowerCase())}</div>
      <div class="hero__bedrag" style="color:${hoofd < 0 ? "var(--uitgave)" : "var(--tekst)"}">${geld(hoofd)}</div>
      <div class="hero__bij">${esc(onder)}</div>
      ${stand.soort === "sparen" && potje.doelBedrag > 0 ? `
        ${voortgang(stand.saldo, potje.doelBedrag, { kleur: potje.kleur, waarschuwVanaf: 2 })}
        <div class="hero__bij" style="margin-top:8px">
          ${procent(stand.saldo, potje.doelBedrag)} van ${geld(potje.doelBedrag)}
        </div>` : ""}
      ${stand.soort === "vrij" && stand.maandbedrag > 0 ? voortgang(stand.ditUit, stand.maandbedrag) : ""}
    </div>

    ${stand.soort === "vast" ? `
      <div class="signaal signaal--info">
        <span class="signaal__icoon">🏠</span>
        <span>
          <span class="signaal__titel">Hier hoef je niets bij te houden</span>
          <span class="signaal__tekst">Dit bedrag gaat er elke maand af en telt mee in je verdeling. Wil je het toch volgen, zet het potje dan op sparen of vrij te besteden.</span>
        </span>
      </div>
      <div class="knoprij knoprij--gelijk">
        ${heeftSubpotjes(potje)
          ? `<button class="knop" data-subpotje-nieuw>Onderdeel erbij</button>`
          : `<a class="knop" href="#/verdelen">Bedrag aanpassen</a>`}
        <button class="knop knop--rand" data-bewerk-potje>Potje aanpassen</button>
      </div>` : `
      <div class="knoprij knoprij--gelijk">
        ${stand.soort === "sparen" ? `<a class="knop" href="#/boeken/nieuw/sparen/${esc(id)}">Storten</a>` : ""}
        <a class="knop" href="#/boeken/nieuw/opname/${esc(id)}">Opnemen</a>
        <a class="knop knop--primair" href="#/boeken/nieuw/uitgave/${esc(id)}">Uitgave</a>
      </div>`}

    ${/* Bestaat het potje uit onderdelen, dan verklaren die het bedrag
          hierboven en horen ze er meteen onder. Zijn ze er niet, dan is
          de uitnodiging om ze te maken minder interessant dan wat er de
          afgelopen maanden werkelijk uitging — die gaat dus naar
          onderen. */
      heeftSubpotjes(potje)
        ? subpotjesBlok(potje, stand) + geschiedenisBlok(potje, stand)
        : geschiedenisBlok(potje, stand) + subpotjesBlok(potje, stand)}

    ${stand.soort === "sparen" ? `
      <div class="cijferrij" style="margin-top:14px">
        ${/* Alleen tonen als er iets te tonen is: een beginbedrag van
              nul zegt niets en maakt de rij alleen drukker. */ ""}
        ${stand.startBedrag ? `
          <div class="cijfer">
            <div class="cijfer__waarde op">${geld(stand.startBedrag)}</div>
            <div class="cijfer__label">Zat er al in</div>
          </div>` : ""}
        <div class="cijfer">
          <div class="cijfer__waarde op">${geld(stand.automatisch)}</div>
          <div class="cijfer__label">Automatisch erin</div>
          <div class="cijfer__bij dof">${stand.maandenGevuld} ${stand.maandenGevuld === 1 ? "maand" : "maanden"}</div>
        </div>
        <div class="cijfer">
          <div class="cijfer__waarde op">${geld(stand.gestort)}</div>
          <div class="cijfer__label">Zelf gestort</div>
        </div>
        <div class="cijfer">
          <div class="cijfer__waarde af">${geld(stand.opgenomen)}</div>
          <div class="cijfer__label">Eruit gehaald</div>
        </div>
      </div>` : ""}

    ${/* De lege staat alleen tonen als er verder niets te zien is —
          staat de maandlijst er al, dan is "nog niets geboekt" geen
          nieuws meer maar ruis. */
      stand.soort === "vast" || (!mutaties.length && potGeschiedenis(state, potje).length) ? "" : `
      <div class="sectiekop"><h2>Wat er in en uit ging</h2></div>
      ${mutaties.length
        ? transactieLijst(mutaties, { groepeer: false })
        : leeg({
            icoon: "🫙",
            titel: "Nog niets geboekt",
            tekst: stand.soort === "vrij"
              ? "Je hoeft hier niets te boeken. Doe je het wel, dan zie je precies wat er deze maand nog over is."
              : "Het maandbedrag hoef je niet te boeken; dat rekent de app zelf mee.",
          })}`}

    ${stand.soort === "vast" ? "" : `
      <button class="knop knop--rand knop--breed" data-bewerk-potje style="margin-top:16px">Potje aanpassen</button>`}`;
}

/* ---------------------------------------------------------------
   Wat er per maand uit het potje ging
   ---------------------------------------------------------------
   Een maandbedrag zegt pas iets als je ernaast ziet wat er echt
   uitging. Elke maand een balkje, met de lengte ten opzichte van de
   duurste maand, en het bedrag erachter. Tik een maand aan en je ziet
   waar het heen ging — bij boodschappen per winkel, want dat weet de
   andere app.

   Een potje "vaste last" slaan we over: dat bedrag gaat er per definitie
   elke maand af, daar valt geen geschiedenis over te vertellen.
   --------------------------------------------------------------- */
function geschiedenisBlok(potje, stand) {
  if (stand.soort === "vast") return "";

  const rijen = potGeschiedenis(state, potje);
  if (!rijen.length) return "";

  const top = Math.max(...rijen.map(r => r.totaal), 1);
  const budget = stand.maandbedrag;
  const gemiddeld = rijen.reduce((s, r) => s + r.totaal, 0) / rijen.length;

  /* Het jaar erbij zetten heeft alleen zin als het niet overal
     hetzelfde is — anders kost het twee regels voor niets. */
  const ditJaar = maandNu().slice(0, 4);
  const jaarErbij = rijen.some(r => r.maand.slice(0, 4) !== ditJaar);

  return `
    <div class="sectiekop"><h2>Per maand eruit</h2></div>
    <div class="kaart">
      <div class="maandlijst">
        ${rijen.map(r => `
          <button class="maandbalk ${openMaand === r.maand ? "is-open" : ""}" data-maandbalk="${esc(r.maand)}"
                  aria-expanded="${openMaand === r.maand}">
            <span class="maandbalk__naam">${esc(maandLabel(r.maand, { kort: true, jaar: jaarErbij }))}</span>
            <span class="maandbalk__spoor">
              <span class="maandbalk__vulling ${budget > 0 && r.totaal > budget ? "is-over" : ""}"
                    style="width:${((r.totaal / top) * 100).toFixed(1)}%;${budget > 0 && r.totaal > budget ? "" : `background:${esc(potje.kleur || "var(--accent)")}`}"></span>
              ${budget > 0 && budget < top ? `<span class="maandbalk__streep" style="left:${((budget / top) * 100).toFixed(1)}%"></span>` : ""}
            </span>
            <span class="maandbalk__bedrag">${geld(r.totaal)}</span>
            <span class="maandbalk__pijl dof" aria-hidden="true">${openMaand === r.maand ? "▾" : "›"}</span>
          </button>
          ${openMaand === r.maand ? maandDetail(potje, r) : ""}`).join("")}
      </div>

      <div class="deelsom">
        <span>Gemiddeld per maand</span>
        <span class="bedrag">${geld(gemiddeld)}</span>
      </div>
      <div class="veld__hint" style="margin-top:8px">
        ${budget > 0
          ? `Er gaat ${geld(budget)} per maand in dit potje — dat is het streepje in de balk.`
          : `Er staat geen maandbedrag op dit potje, dus er is niets om tegen af te zetten.`}
        Tik een maand aan om te zien waar het heen ging.
      </div>
    </div>`;
}

function maandDetail(potje, rij) {
  const d = potMaandDetail(state, potje, rij.maand);
  const regels = [
    ...d.winkels.map(w => ({
      naam: w.naam,
      bij: `${w.aantal} ${w.aantal === 1 ? "bon" : "bonnen"}`,
      bedrag: w.bedrag,
    })),
    ...d.boekingen.map(t => ({
      naam: t.omschrijving || "Boeking",
      bij: datumNL(t.datum, { kort: true, metJaar: false }),
      bedrag: Number(t.bedrag) || 0,
    })),
  ];

  if (!regels.length) {
    return `<div class="maanddetail"><span class="dof">Geen uitsplitsing bekend voor deze maand.</span></div>`;
  }

  return `
    <div class="maanddetail">
      ${regels.map(r => `
        <div class="maanddetail__rij">
          <span class="maanddetail__naam">${esc(r.naam)}</span>
          <span class="maanddetail__bij dof">${esc(r.bij)}</span>
          <span class="maanddetail__bedrag bedrag">${geld(r.bedrag)}</span>
        </div>`).join("")}
    </div>`;
}

/* ---------------------------------------------------------------
   Waaruit een potje bestaat
   ---------------------------------------------------------------
   "Vaste lasten € 500" zegt niets; hypotheek, energie en verzekering
   samen € 500 wel. Je kunt elk potje daarom openbreken in onderdelen.
   Het maandbedrag van het potje is dan de som daarvan — de app rekent
   dat bij het opslaan uit, zodat de twee niet uit elkaar lopen.
   --------------------------------------------------------------- */
function subpotjesBlok(potje, stand) {
  const delen = subpotjesVan(potje);
  const kleur = potje.kleur || "var(--accent)";

  if (!delen.length) {
    return `
      <div class="sectiekop"><h2>Waaruit bestaat dit?</h2></div>
      <div class="kaart">
        <p style="font-size:.86rem;color:var(--tekst-zacht);margin:0 0 12px">
          Je kunt ${geld(stand.maandbedrag)} opsplitsen in onderdelen — bijvoorbeeld
          ${stand.soort === "vast" ? "hypotheek, energie en verzekering"
            : stand.soort === "sparen" ? "vakantie, onderhoud en een buffer"
            : "dagelijkse boodschappen en een keer uit eten"}.
          Het potje toont dan nog steeds het totaal, maar je ziet hier waar het uit
          is opgebouwd.
        </p>
        <button class="knop knop--rand knop--breed" data-subpotje-nieuw>Onderdeel toevoegen</button>
      </div>`;
  }

  const som = subpotjesTotaal(potje);

  return `
    <div class="sectiekop">
      <h2>Waaruit bestaat dit?</h2>
      <button class="sectiekop__actie" data-subpotje-nieuw>Erbij</button>
    </div>
    <div class="kaart">
      <div class="deelbalk" aria-hidden="true">
        ${delen.map((d, i) => {
          const deel = som > 0 ? ((Number(d.bedrag) || 0) / som) * 100 : 100 / delen.length;
          return `<span class="deelbalk__stuk" style="width:${deel.toFixed(2)}%;background:${esc(kleur)};opacity:${(1 - i * 0.13).toFixed(2)}"></span>`;
        }).join("")}
      </div>

      ${delen.map(d => `
        <button class="deelrij" data-subpotje="${esc(d.id)}">
          <span class="deelrij__naam">${esc(d.naam || "Naamloos")}</span>
          <span class="deelrij__deel">${som > 0 ? procent(Number(d.bedrag) || 0, som) : "—"}</span>
          <span class="deelrij__bedrag">${geld(d.bedrag)}</span>
          <span class="dof">›</span>
        </button>`).join("")}

      <div class="deelsom">
        <span>Samen</span>
        <span class="bedrag">${geld(som)}</span>
      </div>
      <div class="veld__hint" style="margin-top:8px">
        Dit is meteen het maandbedrag van dit potje. Pas je een onderdeel aan,
        dan verandert het totaal mee.
      </div>
    </div>`;
}

/* ---------------------------------------------------------------
   Koppelen
   --------------------------------------------------------------- */
export function koppel(wortel, params) {
  const kop = document.querySelector(".kop");

  kop?.querySelector("[data-nieuw]")?.addEventListener("click", () => bewerkPotje(null));
  kop?.querySelector("[data-bewerk-potje]")?.addEventListener("click", () =>
    bewerkPotje(state.potjes.find(p => p.id === params[0])));

  wortel.addEventListener("change", e => {
    if (e.target.matches("[data-automatisch]")) {
      zetInstelling({ potjesAutomatisch: e.target.checked });
    }
  });

  wortel.addEventListener("click", async e => {
    if (e.target.closest("[data-nieuw]")) return bewerkPotje(null);
    if (e.target.closest("[data-bewerk-potje]")) return bewerkPotje(state.potjes.find(p => p.id === params[0]));

    const maandbalk = e.target.closest("[data-maandbalk]");
    if (maandbalk) {
      openMaand = openMaand === maandbalk.dataset.maandbalk ? null : maandbalk.dataset.maandbalk;
      return meld();
    }

    if (e.target.closest("[data-subpotje-nieuw]")) {
      return bewerkSubpotje(state.potjes.find(p => p.id === params[0]), null);
    }
    const deel = e.target.closest("[data-subpotje]");
    if (deel) {
      const potje = state.potjes.find(p => p.id === params[0]);
      return bewerkSubpotje(potje, subpotjesVan(potje).find(d => d.id === deel.dataset.subpotje));
    }

    const pot = e.target.closest("[data-potje]");
    if (pot) return ga(`#/potjes/${pot.dataset.potje}`);

    const boeking = e.target.closest("[data-transactie]");
    if (boeking) return ga(`#/boeken/${boeking.dataset.transactie}`);

    const sug = e.target.closest("[data-suggestie]");
    if (sug) {
      if (!eisBewerkrecht()) return;
      const s = POTJE_SUGGESTIES[Number(sug.dataset.suggestie)];
      await bewaarPotje(legPotje({ ...s }));
      melding(`${s.naam} toegevoegd. Vul het bedrag in bij Verdelen.`, "goed");
    }
  });
}

/* ---------------------------------------------------------------
   Een onderdeel toevoegen of aanpassen
   --------------------------------------------------------------- */
async function bewerkSubpotje(potje, bestaand) {
  if (!potje || !eisBewerkrecht()) return;
  const nieuw = !bestaand;
  const d = bestaand ? { ...bestaand } : legSubpotje();
  const anderen = subpotjesVan(potje).filter(x => x.id !== d.id);

  /* Het eerste onderdeel neemt het huidige maandbedrag als voorstel
     over: meestal splits je een bestaand bedrag op, en dan wil je dat
     het totaal niet ineens verspringt. */
  const voorstel = nieuw && !anderen.length ? (Number(potje.maandelijks) || 0) : (Number(d.bedrag) || 0);

  const uitkomst = await dialoog({
    titel: nieuw ? "Onderdeel toevoegen" : d.naam || "Onderdeel",
    onderaan: true,
    inhoud: `
      <div class="veld">
        <label for="dnaam">Waarvoor is dit?</label>
        <input type="text" id="dnaam" value="${esc(d.naam)}" placeholder="Hypotheek, energie, verzekering…">
      </div>
      <div class="veld">
        <label for="dbedrag">Per maand</label>
        <input type="text" id="dbedrag" inputmode="decimal" value="${voorstel ? String(voorstel).replace(".", ",") : ""}" placeholder="0,00">
        <div class="veld__hint">
          ${anderen.length
            ? `De andere onderdelen zijn samen ${geld(anderen.reduce((s, x) => s + (Number(x.bedrag) || 0), 0))}.`
            : `Het potje krijgt de som van alle onderdelen als maandbedrag.`}
        </div>
      </div>
      ${nieuw ? "" : `
        <button class="knop knop--rand knop--breed" data-verwijder style="margin-top:12px">Onderdeel verwijderen</button>`}`,
    knoppen: [
      { label: "Annuleren", waarde: null },
      {
        label: "Opslaan", soort: "primair",
        waardeUit: laag => {
          const naam = laag.querySelector("#dnaam").value.trim();
          if (!naam) { melding("Geef het onderdeel een naam.", "fout"); return undefined; }
          return { ...d, naam, bedrag: leesBedrag(laag.querySelector("#dbedrag").value) || 0 };
        },
      },
    ],
    opOpenen: (laag, sluit) => {
      laag.querySelector("[data-verwijder]")?.addEventListener("click", async () => {
        await bewaarPotje({ ...potje, subpotjes: anderen });
        melding("Onderdeel verwijderd.");
        sluit(null);
      });
      setTimeout(() => laag.querySelector(nieuw ? "#dnaam" : "#dbedrag")?.focus(), 60);
    },
  });

  if (!uitkomst) return;
  const delen = subpotjesVan(potje);
  const bij = nieuw
    ? [...delen, uitkomst]
    : delen.map(x => (x.id === uitkomst.id ? uitkomst : x));
  await bewaarPotje({ ...potje, subpotjes: bij });
  melding(nieuw ? "Onderdeel toegevoegd." : "Opgeslagen.", "goed");
}

/* ---------------------------------------------------------------
   Potje toevoegen of aanpassen
   --------------------------------------------------------------- */
async function bewerkPotje(bestaand) {
  if (!eisBewerkrecht()) return;
  const p = bestaand ? { ...bestaand } : legPotje();
  const nieuw = !bestaand;

  const uitkomst = await dialoog({
    titel: nieuw ? "Nieuw potje" : p.naam,
    onderaan: true,
    inhoud: `
      <div class="veld">
        <span class="veld__label">Wat voor potje is dit?</span>
        <div class="soortkeuze" id="ksoort">
          ${Object.entries(POTSOORTEN).map(([id, info]) => `
            <button type="button" data-soort="${id}" aria-pressed="${potSoort(p) === id}">
              <span class="soortkeuze__icoon">${esc(info.icoon)}</span>
              <span>
                <span class="soortkeuze__titel">${esc(info.label)}</span>
                <span class="soortkeuze__uitleg">${esc(info.uitleg)}</span>
              </span>
            </button>`).join("")}
        </div>
      </div>
      <div class="veld">
        <label for="knaam">Naam</label>
        <input type="text" id="knaam" value="${esc(p.naam)}" placeholder="Vakantie, auto, kleding…">
      </div>
      <div class="veldrij">
        <div class="veld">
          <label for="kmaand">Per maand</label>
          <input type="text" id="kmaand" inputmode="decimal" value="${p.maandelijks ? String(p.maandelijks).replace(".", ",") : ""}"
                 placeholder="0,00" ${heeftSubpotjes(p) ? "disabled" : ""}>
          ${heeftSubpotjes(p) ? `<div class="veld__hint">Volgt uit de ${subpotjesVan(p).length} onderdelen samen.</div>` : ""}
        </div>
        <div class="veld">
          <label for="kdoel">Streefbedrag</label>
          <input type="text" id="kdoel" inputmode="decimal" value="${p.doelBedrag ? String(p.doelBedrag).replace(".", ",") : ""}" placeholder="optioneel">
        </div>
      </div>
      <div class="veld">
        <label for="kstart">Vullen vanaf</label>
        <input type="month" id="kstart" value="${esc(p.startMaand || maandNu())}">
        <div class="veld__hint">Vanaf deze maand telt de app het maandbedrag mee.</div>
      </div>
      ${/* Zonder dit begint elk potje op nul, en lopen je potjes samen
            altijd achter op wat er werkelijk op je rekening staat — ook
            als je verder alles netjes bijhoudt. Alleen bij een
            spaarpotje van betekenis; de andere twee gaan per maand. */ ""}
      <div class="veld" data-startbedrag ${potSoort(p) === "sparen" ? "" : "hidden"}>
        <label for="kstartbedrag">Zat er al iets in?</label>
        <input type="text" id="kstartbedrag" inputmode="decimal"
               value="${p.startBedrag ? String(p.startBedrag).replace(".", ",") : ""}" placeholder="0,00">
        <div class="veld__hint">
          Het bedrag dat er bij de start al in zat. Hiermee sluit je potje aan op je
          echte saldo, in plaats van vanaf nul te beginnen.
        </div>
      </div>
      <div class="veld">
        <span class="veld__label">Icoon</span>
        <div class="iconenraster" id="kiconen">
          ${ICONEN.map(i => `<button type="button" data-icoon="${esc(i)}" aria-pressed="${i === p.icoon}">${esc(i)}</button>`).join("")}
        </div>
      </div>
      <div class="veld">
        <span class="veld__label">Kleur</span>
        <div class="kleuren" id="kkleuren">
          ${KLEUREN.map(k => `<button type="button" data-kleur="${esc(k)}" style="background:${esc(k)}" aria-pressed="${k === p.kleur}" aria-label="Kleur"></button>`).join("")}
        </div>
      </div>
      ${nieuw ? "" : `
        <div class="schakelrij">
          <span class="schakelrij__tekst">
            <span class="schakelrij__titel">Actief</span>
            <span class="schakelrij__uitleg">Uit betekent: geen automatische storting meer.</span>
          </span>
          <label class="schakelaar">
            <input type="checkbox" id="kactief" ${p.actief !== false ? "checked" : ""}>
            <span class="schakelaar__spoor"></span>
          </label>
        </div>
        <button class="knop knop--rand knop--breed" data-verwijder style="margin-top:12px">Potje verwijderen</button>`}`,
    knoppen: [
      { label: "Annuleren", waarde: null },
      {
        label: "Opslaan", soort: "primair",
        waardeUit: laag => {
          const naam = laag.querySelector("#knaam").value.trim();
          if (!naam) { melding("Geef het potje een naam.", "fout"); return undefined; }
          return {
            ...p,
            naam,
            soort: laag.querySelector("[data-soort][aria-pressed=true]")?.dataset.soort || potSoort(p),
            maandelijks: leesBedrag(laag.querySelector("#kmaand").value) || 0,
            doelBedrag: leesBedrag(laag.querySelector("#kdoel").value),
            startBedrag: leesBedrag(laag.querySelector("#kstartbedrag").value) || 0,
            startMaand: laag.querySelector("#kstart").value || maandNu(),
            icoon: laag.querySelector("[data-icoon][aria-pressed=true]")?.dataset.icoon || p.icoon,
            kleur: laag.querySelector("[data-kleur][aria-pressed=true]")?.dataset.kleur || p.kleur,
            actief: laag.querySelector("#kactief")?.checked ?? true,
          };
        },
      },
    ],
    opOpenen: (laag, sluit) => {
      const kiezer = (houder, attribuut) => {
        laag.querySelector(houder)?.addEventListener("click", e => {
          const knop = e.target.closest(`[${attribuut}]`);
          if (!knop) return;
          laag.querySelectorAll(`[${attribuut}]`).forEach(k => k.setAttribute("aria-pressed", String(k === knop)));

          /* Een beginbedrag heeft alleen bij een spaarpotje betekenis.
             Het laten staan bij de andere twee zou een vraag stellen
             waar het antwoord niets doet. */
          if (attribuut === "data-soort") {
            const vak = laag.querySelector("[data-startbedrag]");
            if (vak) vak.hidden = knop.dataset.soort !== "sparen";
          }
        });
      };
      kiezer("#kiconen", "data-icoon");
      kiezer("#kkleuren", "data-kleur");
      kiezer("#ksoort", "data-soort");

      laag.querySelector("[data-verwijder]")?.addEventListener("click", async () => {
        const zeker = await bevestig(
          `"${p.naam}" wordt verwijderd. Boekingen die eraan hangen blijven staan, maar zijn dan niet meer aan een potje gekoppeld.`,
          { bevestigLabel: "Verwijderen", gevaar: true });
        if (!zeker) return;
        await wisPotje(p.id);
        melding("Potje verwijderd.");
        sluit(null);
        terug("#/potjes");
      });

      if (nieuw) setTimeout(() => laag.querySelector("#knaam")?.focus(), 60);
    },
  });

  if (!uitkomst) return;
  await bewaarPotje(uitkomst);
  melding(nieuw ? "Potje aangemaakt." : "Opgeslagen.", "goed");
}
