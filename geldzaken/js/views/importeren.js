/* =====================================================================
   GELDZAKEN — bankbestand inlezen
   =====================================================================
   Een maand handmatig overtikken doet niemand vol. Daarom kun je hier
   het CSV-bestand uit je internetbankieren inlezen.

   Twee soorten bestanden:

     CSV   het meest gebruikte exportformaat. De app herkent de grote
           banken aan hun kolomnamen; kent hij de jouwe niet, dan wijs
           je in drie klikken zelf aan welke kolom wat is.
     CAMT  het officiële bankformaat (camt.053, een XML-bestand). Daar
           valt niets aan te kiezen: datum, bedrag, tegenpartij en
           omschrijving staan er met naam en toenaam in.

   Wat er gebeurt:
     1. het bestand wordt uitgelezen
     2. bij CSV herkent de app de bank aan de kolomnamen — lukt dat
        niet, dan wijs je de kolommen zelf aan
     3. elke regel krijgt alvast een categorie op basis van de
        omschrijving en van wat jij eerder hebt ingedeeld
     4. regels die je al hebt staan worden herkend en uitgevinkt, zodat
        je niet per ongeluk alles dubbel boekt

   Pas als je op "Toevoegen" drukt gaat er iets de boekhouding in.
   ===================================================================== */

import { esc, geld, datumNL, melding, kiesBestand, leesTekst,
         normaliseer, vandaagISO } from "../util.js";
import { state, bewaarVeelTransacties, raadCategorie, raadPotje, leerRegel,
         standaardRekening, meld, eenvoudig } from "../store.js";
import * as Bank from "../bank.js";
import { herkenVerhuizingen, verhuizingBestaatAl, VERHUIZINGEN, soortVerhuizing } from "../overboeking.js";
import { BANKPROFIELEN } from "../data/standaard.js";
import { leeg, rekeningOpties, categorieOpties, potjeOpties } from "./onderdelen.js";
import { ga, eisBewerkrecht } from "../app.js";

export const titel = () => "Bankbestand inlezen";
export const ondertitel = () => "CSV of CAMT uit je internetbankieren";
export const terugknop = true;
export const terugNaar = "#/maand";

/* De stand van het inleesproces. Blijft staan zolang je op dit scherm
   bent, ook als het scherm tussendoor hertekend wordt. */
let stap = "kies";        // kies | koppelen | controleren
let tabel = null;         // { kop: [], rijen: [[]] }
let profiel = null;
let kolommen = { datum: "", omschrijving: "", bedrag: "", richting: "" };
let voorstellen = [];     // { transactie, dubbel, kies }
let rekeningKeuze = "";

export function opBinnenkomst() {
  /* De rekening waar je bankkoppeling aan hangt gaat voor. Pas als die
     er niet is valt hij terug op je standaardrekening — anders belandt
     alles daarop, ook als het ergens anders vandaan komt.

     Dit is de keuze voor een bestand dat je zelf kiest. Komt het van je
     bankkoppeling, dan weet elke boeking zelf al waar hij heen moet. */
  if (stap === "kies") {
    rekeningKeuze = (Bank.gekoppeld() ? Bank.boekOpRekening()?.id : null)
      || standaardRekening()?.id || "";
  }
}

/* ---------------------------------------------------------------
   Tekenen
   --------------------------------------------------------------- */
export function html() {
  if (stap === "controleren") return controleren();
  if (stap === "koppelen") return koppelen();
  return kiesScherm();
}

function kiesScherm() {
  const b = Bank.bank;

  return `
    ${Bank.gekoppeld() ? `
      <div class="kaart">
        <div class="kaart__kop"><h2>🏦 Rechtstreeks van je bank</h2></div>
        <p style="font-size:.86rem;color:var(--tekst-zacht);margin:0 0 12px">
          ${esc(b.bankNaam || "Je bank")}${b.rekeningen.length === 1 && b.rekeningen[0].iban
            ? ` · ${esc(b.rekeningen[0].iban)}`
            : b.rekeningen.length > 1 ? ` · ${b.rekeningen.length} rekeningen` : ""}.
          ${b.laatst
            ? `Laatst opgehaald op ${esc(datumNL(new Date(b.laatst).toISOString().slice(0, 10), { kort: true }))}.
               We beginnen een week daarvóór, zodat er niets tussenuit valt.`
            : `De eerste keer halen we zoveel historie op als je bank geeft — meestal negentig dagen.`}
        </p>
        <button class="knop knop--primair knop--breed" data-bank-haal ${b.bezig ? "disabled" : ""}>
          ${b.bezig ? "Bezig met ophalen…"
            : b.wachtend.length ? `${b.wachtend.length} opgehaalde ${b.wachtend.length === 1 ? "boeking" : "boekingen"} nakijken`
            : "Transacties ophalen"}
        </button>
        ${b.fout ? `<div class="veld__fout">${esc(b.fout)}</div>` : ""}
      </div>

      <div class="sectiekop"><h2>Of een bestand</h2></div>
    ` : ""}

    <div class="kaart">
      <div class="kaart__kop"><h2>Zo werkt het</h2></div>
      <ol style="margin:0;padding-left:20px;font-size:.88rem;color:var(--tekst-zacht);line-height:1.6">
        <li>Download bij je bank een CSV- of CAMT-bestand van de periode die je wilt.</li>
        <li>Kies dat bestand hieronder.</li>
        <li>Controleer wat de app ervan maakt en vink af wat je niet wilt.</li>
      </ol>
      <div class="veld__hint">
        <strong>CSV</strong> herkent de app zonder instellen bij ${BANKPROFIELEN.filter(p => p.id !== "geldzaken").map(p => p.naam).join(", ")};
        een andere bank kan ook, dan wijs je zelf aan welke kolom wat is.
        <strong>CAMT</strong> (camt.053, het XML-bestand dat elke bank aanbiedt) werkt altijd meteen.
      </div>
    </div>

    <div class="veld">
      <label for="ibank">Op welke rekening</label>
      <select id="ibank">${rekeningOpties(rekeningKeuze, { leegLabel: "— geen rekening —" })}</select>
    </div>

    <button class="knop ${Bank.gekoppeld() ? "" : "knop--primair"} knop--breed" data-kies-bestand>Kies een bestand</button>

    ${!Bank.ingesteld() ? `
      <p class="veld__hint" style="margin-top:14px">
        Liever niet elke maand downloaden? Je bank kan ook rechtstreeks worden uitgelezen.
        Dat zet je aan onder <a href="#/instellingen">⚙️ → Je bank</a>.
      </p>` : ""}

    ${eenvoudig() ? `
      <p class="veld__hint" style="margin-top:14px">
        Je houdt bij op hoofdlijnen, dus hoef je hier niets mee. Doe je het toch, dan kun je
        elke uitgave aan een potje hangen — bij een potje "vrij te besteden" zie je daarna
        precies wat er deze maand nog over is.
      </p>` : ""}`;
}

function koppelen() {
  const opties = gekozen => `<option value="">— kies —</option>` +
    tabel.kop.map(k => `<option value="${esc(k)}" ${k === gekozen ? "selected" : ""}>${esc(k)}</option>`).join("");

  return `
    <div class="signaal signaal--let-op">
      <span class="signaal__icoon">🧭</span>
      <span>
        <span class="signaal__titel">Deze bank ken ik nog niet</span>
        <span class="signaal__tekst">Wijs even aan welke kolom wat betekent, dan gaat de rest vanzelf.</span>
      </span>
    </div>

    <div class="veld">
      <label for="kdatum">Kolom met de datum</label>
      <select id="kdatum">${opties(kolommen.datum)}</select>
    </div>
    <div class="veld">
      <label for="komschrijving">Kolom met de omschrijving</label>
      <select id="komschrijving">${opties(kolommen.omschrijving)}</select>
    </div>
    <div class="veld">
      <label for="kbedrag">Kolom met het bedrag</label>
      <select id="kbedrag">${opties(kolommen.bedrag)}</select>
    </div>
    <div class="veld">
      <label for="krichting">Kolom met af/bij (optioneel)</label>
      <select id="krichting">${opties(kolommen.richting)}</select>
      <div class="veld__hint">Staat het minteken al in het bedrag zelf? Laat dit dan leeg.</div>
    </div>

    <div class="kaart">
      <div class="kaart__kop"><h2>Eerste regel uit je bestand</h2></div>
      <div class="tabelrol">
        <table class="tabel">
          <tbody>
            ${tabel.kop.map((k, i) => `
              <tr><td class="dof">${esc(k)}</td><td>${esc(tabel.rijen[0]?.[i] || "")}</td></tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="knoprij knoprij--gelijk">
      <button class="knop" data-opnieuw>Ander bestand</button>
      <button class="knop knop--primair" data-verder>Verder</button>
    </div>`;
}

function controleren() {
  const teDoen = voorstellen.filter(v => v.kies);
  const dubbel = voorstellen.filter(v => v.dubbel).length;

  /* Op hoofdlijnen denk je in potjes, niet in categorieën. Dus laten we
     bij elke regel zien wat er het meest toe doet. */
  const opPotjes = eenvoudig() && state.potjes.length > 0;
  const zonderIndeling = teDoen.filter(v => {
    const t = v.transactie;
    if (VERHUIZINGEN.includes(t.soort)) return false;     // geld verhuist, er valt niets in te delen
    return opPotjes ? (t.soort === "uitgave" && !t.potje) : !t.categorie;
  }).length;
  const verhuisd = teDoen.filter(v => VERHUIZINGEN.includes(v.transactie.soort)).length;

  return `
    <div class="cijferrij cijferrij--twee">
      <div class="cijfer">
        <div class="cijfer__waarde">${teDoen.length}</div>
        <div class="cijfer__label">Worden toegevoegd</div>
      </div>
      <div class="cijfer">
        <div class="cijfer__waarde">${dubbel}</div>
        <div class="cijfer__label">Stonden er al in</div>
      </div>
    </div>

    ${verhuisd ? `
      <div class="signaal signaal--goed">
        <span class="signaal__icoon">⇄</span>
        <span>
          <span class="signaal__titel">${verhuisd} ${verhuisd === 1 ? "verhuizing" : "verhuizingen"} tussen je eigen rekeningen</span>
          <span class="signaal__tekst">Herkend aan de rekening van de tegenpartij. Die tellen niet als
            inkomst of uitgave — naar je spaarrekening telt als sparen.</span>
        </span>
      </div>` : ""}

    ${zonderIndeling ? `
      <div class="signaal signaal--info">
        <span class="signaal__icoon">${opPotjes ? "🫙" : "🏷️"}</span>
        <span>
          <span class="signaal__titel">${zonderIndeling} ${opPotjes ? "zonder potje" : "zonder categorie"}</span>
          <span class="signaal__tekst">${opPotjes
            ? "Hang ze aan een potje, dan gaat het bedrag daar vanaf. Laat je het leeg, dan komt de boeking er gewoon in te staan."
            : "Je kunt ze hier indelen, of het later per boeking doen. De app onthoudt je keuze voor de volgende keer."}</span>
        </span>
      </div>` : ""}

    <div class="knoprij" style="margin-bottom:12px">
      <button class="knop knop--klein" data-alles>Alles aan</button>
      <button class="knop knop--klein" data-niets>Alles uit</button>
      <button class="knop knop--klein" data-alleen-nieuw>Alleen nieuwe</button>
    </div>

    <div class="lijst">
      ${voorstellen.map((v, i) => regelHtml(v, i, opPotjes)).join("")}
    </div>

    <div class="knoprij knoprij--gelijk" style="margin-top:16px">
      <button class="knop" data-opnieuw>Annuleren</button>
      <button class="knop knop--primair" data-toevoegen ${teDoen.length ? "" : "disabled"}>
        ${teDoen.length} toevoegen
      </button>
    </div>`;
}

/* ---------------------------------------------------------------
   Eén regel in het nakijkscherm
   ---------------------------------------------------------------
   Drie dingen die je per regel moet kunnen zien en zeggen: van welke
   rekening hij komt — met twee rekeningen is dat niet vanzelfsprekend —,
   wat voor geld het is, en waar het heen gaat.

   De soort heeft drie keuzes, niet vijf. "Tussen eigen rekeningen" is
   genoeg om te zeggen: dit is geen inkomst of uitgave. Of het dan sparen,
   een opname of een gewone overboeking is volgt uit de soort rekening,
   en dat rekent de app zelf uit.
   --------------------------------------------------------------- */
const rekNaam = id => state.rekeningen.find(r => r.id === id)?.naam || "geen rekening";

const WAT_HET_IS = {
  sparen: "telt als sparen",
  opname: "telt als opname van je spaargeld",
  overboeking: "telt niet als inkomst of uitgave",
};

function regelHtml(v, i, opPotjes) {
  const t = v.transactie;
  const verhuizing = VERHUIZINGEN.includes(t.soort);
  const keuze = verhuizing ? "eigen" : t.soort === "inkomst" ? "inkomst" : "uitgave";
  const anderen = state.rekeningen.filter(r => r.id !== v.hier);
  const met = v.richting === "af" ? t.naarRekening : t.rekening;

  const waar = verhuizing
    ? `${esc(rekNaam(t.rekening))} → ${esc(rekNaam(t.naarRekening))} · ${WAT_HET_IS[t.soort]}`
    : esc(rekNaam(t.rekening));

  const bedrag = verhuizing
    ? `<span class="rij__bedrag dof">⇄ ${geld(t.bedrag)}</span>`
    : `<span class="rij__bedrag ${t.soort === "inkomst" ? "op" : ""}">${t.soort === "inkomst" ? "+" : "−"}${geld(t.bedrag)}</span>`;

  const kiesSoort = `
    <select data-soort="${i}" aria-label="Wat is dit?" class="regelkeuze">
      <option value="uitgave" ${keuze === "uitgave" ? "selected" : ""}>Uitgave</option>
      <option value="inkomst" ${keuze === "inkomst" ? "selected" : ""}>Inkomst</option>
      ${anderen.length ? `<option value="eigen" ${keuze === "eigen" ? "selected" : ""}>Tussen eigen rekeningen</option>` : ""}
    </select>`;

  let tweede = "";
  if (verhuizing) {
    tweede = `
      <select data-met="${i}" aria-label="${v.richting === "af" ? "Naar welke rekening" : "Van welke rekening"}" class="regelkeuze">
        ${anderen.map(r => `<option value="${esc(r.id)}" ${r.id === met ? "selected" : ""}>${v.richting === "af" ? "naar" : "van"} ${esc(r.naam)}</option>`).join("")}
      </select>`;
  } else if (opPotjes && t.soort === "uitgave") {
    tweede = `<select data-pot="${i}" class="regelkeuze">${potjeOpties(t.potje, { leegLabel: "— zonder potje —" })}</select>`;
  } else if (!opPotjes) {
    tweede = `<select data-cat="${i}" class="regelkeuze">${categorieOpties(t.categorie, t.soort === "inkomst" ? "inkomst" : "uitgave")}</select>`;
  }

  return `
    <div class="rij" style="${v.kies ? "" : "opacity:.5"}">
      <label class="schakelaar" style="width:26px;height:26px;flex:none">
        <input type="checkbox" data-kies="${i}" ${v.kies ? "checked" : ""} style="width:26px;height:26px;accent-color:var(--accent);opacity:1;position:static">
      </label>
      <span class="rij__midden">
        <span class="rij__titel">${esc(t.omschrijving || "Zonder omschrijving")}</span>
        <span class="rij__sub">
          ${esc(datumNL(t.datum, { kort: true }))} · ${waar}
          ${v.dubbel ? ` · <span style="color:var(--let-op)">stond er al in</span>` : ""}
          ${v.spiegel ? ` · <span style="color:var(--let-op)">andere kant van dezelfde verhuizing</span>` : ""}
        </span>
        <span class="regelkeuzes">${kiesSoort}${tweede}</span>
      </span>
      <span class="rij__rechts">${bedrag}</span>
    </div>`;
}

/* De soort van een regel bijstellen. De kant op die het geld ging komt
   van je bank en blijft staan: wat jij zegt is alleen wát het is. */
function zetSoort(v, keuze, met = "") {
  const t = v.transactie;

  if (keuze === "eigen") {
    const anderen = state.rekeningen.filter(r => r.id !== v.hier);
    const eerder = VERHUIZINGEN.includes(t.soort)
      ? (v.richting === "af" ? t.naarRekening : t.rekening) : "";
    const ander = met || eerder || anderen[0]?.id || "";
    const van = v.richting === "af" ? v.hier : ander;
    const naar = v.richting === "af" ? ander : v.hier;
    Object.assign(t, {
      rekening: van, naarRekening: naar,
      soort: soortVerhuizing(van, naar, state.rekeningen),
      categorie: "", potje: "",
    });
    return;
  }

  t.soort = keuze === "inkomst" ? "inkomst" : "uitgave";
  t.rekening = v.hier;
  t.naarRekening = "";
  t.categorie = raadCategorie(t.omschrijving, t.soort, v.leersleutel);
  t.potje = t.soort === "uitgave" ? raadPotje(t.omschrijving, t.categorie, v.leersleutel) : "";
}

/* ---------------------------------------------------------------
   Koppelen van het scherm
   --------------------------------------------------------------- */
export function koppel(wortel) {
  wortel.addEventListener("change", e => {
    if (e.target.id === "ibank") {
      rekeningKeuze = e.target.value;
      return;
    }
    if (e.target.matches("[data-kies]")) {
      voorstellen[Number(e.target.dataset.kies)].kies = e.target.checked;
      return meld();
    }
    /* Wat is het: uitgave, inkomst of tussen je eigen rekeningen. Dat
       verandert welke tweede keuze erbij hoort, dus daarna tekenen. */
    if (e.target.matches("[data-soort]")) {
      zetSoort(voorstellen[Number(e.target.dataset.soort)], e.target.value);
      return meld();
    }
    if (e.target.matches("[data-met]")) {
      zetSoort(voorstellen[Number(e.target.dataset.met)], "eigen", e.target.value);
      return meld();
    }
    /* Zet jij iets ergens anders onder, dan onthoudt de app dat. De
       volgende keer staat dezelfde winkel vanzelf goed. Bij een boeking
       van de bank leren we op de tegenpartij: die naam is schoon,
       terwijl er in de omschrijving pasnummers en plaatsen staan. */
    if (e.target.matches("[data-cat]")) {
      const v = voorstellen[Number(e.target.dataset.cat)];
      v.transactie.categorie = e.target.value;
      if (e.target.value) leerRegel(v.leersleutel || v.transactie.omschrijving, { categorie: e.target.value });
      return;
    }
    if (e.target.matches("[data-pot]")) {
      const v = voorstellen[Number(e.target.dataset.pot)];
      v.transactie.potje = e.target.value;
      if (e.target.value) leerRegel(v.leersleutel || v.transactie.omschrijving, { potje: e.target.value });
      return;
    }
    if (["kdatum", "komschrijving", "kbedrag", "krichting"].includes(e.target.id)) {
      kolommen[e.target.id.slice(1)] = e.target.value;
    }
  });

  wortel.addEventListener("click", e => {
    if (e.target.closest("[data-bank-haal]")) return haalVanBank();
    if (e.target.closest("[data-kies-bestand]")) return leesBestand();
    if (e.target.closest("[data-opnieuw]")) { herstart(); return meld(); }
    if (e.target.closest("[data-verder]")) return maakVoorstellen();
    if (e.target.closest("[data-alles]")) { voorstellen.forEach(v => v.kies = !v.spiegel); return meld(); }
    if (e.target.closest("[data-niets]")) { voorstellen.forEach(v => v.kies = false); return meld(); }
    if (e.target.closest("[data-alleen-nieuw]")) { voorstellen.forEach(v => v.kies = !v.dubbel && !v.spiegel); return meld(); }
    if (e.target.closest("[data-toevoegen]")) return toevoegen();
  });
}

function herstart() {
  stap = "kies";
  tabel = null;
  profiel = null;
  voorstellen = [];
  kolommen = { datum: "", omschrijving: "", bedrag: "", richting: "" };
}

async function leesBestand() {
  const bestand = await kiesBestand(".csv,.xml,.txt,text/csv,text/xml,application/xml");
  if (!bestand) return;

  try {
    const tekst = await leesTekst(bestand);
    if (!tekst.trim()) throw new Error("Het bestand is leeg.");

    /* Een CAMT-bestand is XML en heeft geen kolommen om te kiezen. */
    if (/^\s*(<\?xml|<Document|<[A-Za-z0-9]+:Document)/.test(tekst)) {
      const ruwe = leesCAMT(tekst);
      if (!ruwe.length) throw new Error("Er staan geen boekingen in dit CAMT-bestand.");
      tabel = null;
      profiel = { id: "camt", naam: "CAMT" };
      verwerkRuwe(ruwe);
      return;
    }

    tabel = leesCSV(tekst);
    if (!tabel || tabel.rijen.length === 0) throw new Error("Er staan geen regels in dit bestand.");

    profiel = herkenProfiel(tabel.kop);
    if (profiel) {
      kolommen = {
        datum: profiel.datum,
        omschrijving: profiel.omschrijving[0],
        bedrag: profiel.bedrag,
        richting: profiel.richting?.kolom || "",
      };
      maakVoorstellen();
    } else {
      raadKolommen();
      stap = "koppelen";
      meld();
    }
  } catch (e) {
    melding("Inlezen lukte niet: " + e.message, "fout");
  }
}

/* ---------------------------------------------------------------
   CAMT.053 uitlezen
   ---------------------------------------------------------------
   Het officiële bankformaat. Elke boeking is een <Ntry> met een bedrag,
   een richting (DBIT of CRDT) en een boekdatum. De naam van de
   tegenpartij en de omschrijving zitten een paar lagen dieper.

   We zoeken op de lokale naam van elk element, want de ene bank zet er
   een naamruimteprefix voor en de andere niet.

   Eén <Ntry> kan meerdere <TxDtls> bevatten — een verzamelboeking van
   bijvoorbeeld twintig incasso's. Als die elk een eigen bedrag hebben
   splitsen we ze, anders zou je één regel van duizend euro overhouden.
   --------------------------------------------------------------- */
function leesCAMT(tekst) {
  const doc = new DOMParser().parseFromString(tekst, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("Dit XML-bestand is beschadigd.");

  const kinderen = (el, naam) => el ? [...el.getElementsByTagNameNS("*", naam)] : [];
  const eerste = (el, naam) => kinderen(el, naam)[0] || null;
  const tekstVan = (el, naam) => eerste(el, naam)?.textContent.trim() || "";

  const uit = [];

  for (const ntry of kinderen(doc, "Ntry")) {
    const richting = tekstVan(ntry, "CdtDbtInd").toUpperCase();
    const isAf = richting === "DBIT";
    const datum = tekstVan(eerste(ntry, "BookgDt"), "Dt") ||
                  tekstVan(eerste(ntry, "ValDt"), "Dt") ||
                  tekstVan(ntry, "Dt");
    if (!datum) continue;

    const details = kinderen(ntry, "TxDtls");
    const eigenBedragen = details.filter(d => tekstVan(d, "Amt"));
    const regels = eigenBedragen.length > 1 ? eigenBedragen : [details[0] || null];

    for (const detail of regels) {
      const bedrag = Number(
        (detail && eigenBedragen.length > 1 ? tekstVan(detail, "Amt") : tekstVan(ntry, "Amt")) || 0
      );
      if (!isFinite(bedrag) || bedrag === 0) continue;

      /* Bij een afschrijving is de tegenpartij de begunstigde, bij een
         bijschrijving juist de opdrachtgever. */
      const partijen = detail ? eerste(detail, "RltdPties") : null;
      const naam = tekstVan(eerste(partijen, isAf ? "Cdtr" : "Dbtr"), "Nm") ||
                   tekstVan(eerste(partijen, isAf ? "Dbtr" : "Cdtr"), "Nm");

      const mededeling = (detail ? kinderen(eerste(detail, "RmtInf"), "Ustrd") : [])
        .map(el => el.textContent.trim()).filter(Boolean).join(" ");
      const extra = tekstVan(ntry, "AddtlNtryInf");

      const omschrijving = [naam, mededeling || extra]
        .filter(Boolean).join(" — ").slice(0, 140) || extra || "Boeking";

      uit.push({
        datum: datum.slice(0, 10),
        bedrag: Math.abs(bedrag),
        soort: isAf ? "uitgave" : "inkomst",
        omschrijving,
      });
    }
  }

  return uit;
}

/* ---------------------------------------------------------------
   CSV uitlezen
   ---------------------------------------------------------------
   Kleine parser die aanhalingstekens begrijpt. Het scheidingsteken
   raden we uit de eerste regel: puntkomma is in Nederland het meest
   voorkomend, maar komma en tab komen ook voor.
   --------------------------------------------------------------- */
function leesCSV(tekst) {
  const schoon = tekst.replace(/^﻿/, "").replace(/\r\n?/g, "\n").trim();
  if (!schoon) return null;

  const eerste = schoon.split("\n")[0];
  const scheiding = [";", "\t", ","]
    .map(teken => ({ teken, aantal: eerste.split(teken).length }))
    .sort((a, b) => b.aantal - a.aantal)[0].teken;

  const rijen = [];
  let rij = [], veld = "", inAanhaling = false;

  for (let i = 0; i < schoon.length; i++) {
    const teken = schoon[i];

    if (inAanhaling) {
      if (teken === '"') {
        if (schoon[i + 1] === '"') { veld += '"'; i++; }
        else inAanhaling = false;
      } else veld += teken;
      continue;
    }

    if (teken === '"') { inAanhaling = true; continue; }
    if (teken === scheiding) { rij.push(veld.trim()); veld = ""; continue; }
    if (teken === "\n") { rij.push(veld.trim()); rijen.push(rij); rij = []; veld = ""; continue; }
    veld += teken;
  }
  rij.push(veld.trim());
  rijen.push(rij);

  const kop = rijen.shift().map(k => k.trim());
  return { kop, rijen: rijen.filter(r => r.some(v => v !== "")) };
}

function herkenProfiel(kop) {
  const namen = kop.map(k => normaliseer(k));
  return BANKPROFIELEN.find(p => p.herken.every(h => namen.includes(normaliseer(h)))) || null;
}

/* Zonder profiel: een gok op basis van de kolomnamen. */
function raadKolommen() {
  const vind = woorden => tabel.kop.find(k => woorden.some(w => normaliseer(k).includes(w))) || "";
  kolommen = {
    datum: vind(["datum", "date", "boekdatum"]),
    omschrijving: vind(["omschrijving", "naam", "description", "counterparty", "mededeling"]),
    bedrag: vind(["bedrag", "amount"]),
    richting: vind(["af bij", "af/bij", "debit", "credit", "bij/af"]),
  };
}

/* ---------------------------------------------------------------
   Van tabel naar boekingen
   --------------------------------------------------------------- */
function maakVoorstellen() {
  const index = naam => tabel.kop.findIndex(k => normaliseer(k) === normaliseer(naam));

  const iDatum = index(kolommen.datum);
  const iBedrag = index(kolommen.bedrag);
  const iRichting = kolommen.richting ? index(kolommen.richting) : -1;
  const omschrijvingKolommen = (profiel?.omschrijving || [kolommen.omschrijving])
    .map(index).filter(i => i >= 0);

  if (iDatum < 0 || iBedrag < 0) {
    melding("Kies in elk geval een datum- en een bedragkolom.", "fout");
    return;
  }

  const afWoorden = profiel?.richting?.af || ["af", "debit", "d"];

  const ruwe = tabel.rijen.map(rij => {
    const datum = leesDatum(rij[iDatum]);
    const bedrag = leesBankBedrag(rij[iBedrag] || "");
    if (!datum || bedrag == null) return null;

    const soort = iRichting >= 0
      ? (afWoorden.includes(normaliseer(rij[iRichting])) ? "uitgave" : "inkomst")
      : (bedrag < 0 ? "uitgave" : "inkomst");

    return {
      datum,
      bedrag: Math.abs(bedrag),
      soort,
      omschrijving: omschrijvingKolommen.map(i => rij[i]).filter(Boolean).join(" — ").slice(0, 140),
    };
  }).filter(Boolean);

  verwerkRuwe(ruwe);
}

/* ---------------------------------------------------------------
   Van ruwe regels naar voorstellen
   ---------------------------------------------------------------
   Hierlangs gaat alles, of het nu uit een CSV of uit een CAMT-bestand
   komt: een categorie raden, een potje raden, en kijken of je de
   boeking niet allang hebt staan.
   --------------------------------------------------------------- */
function verwerkRuwe(ruwe) {
  voorstellen = ruwe.map(r => {
    const categorie = raadCategorie(r.omschrijving, r.soort === "inkomst" ? "inkomst" : "uitgave");
    return {
      transactie: {
        ...r,
        categorie,
        potje: r.soort === "uitgave" ? raadPotje(r.omschrijving, categorie) : "",
        rekening: rekeningKeuze,
      },
      hier: rekeningKeuze,
      richting: r.soort === "inkomst" ? "bij" : "af",
      dubbel: false,
      kies: true,
    };
  });

  /* Wat er al in staat herkennen: zelfde dag, zelfde bedrag, en een
     omschrijving die op hetzelfde begint. Die laatste voorwaarde is er
     omdat je op één dag twee keer hetzelfde bedrag kunt uitgeven — maar
     zelden bij dezelfde winkel. De bank schrijft er meestal een
     pasnummer of plaats achter, dus we vergelijken alleen het begin. */
  markeerDubbel();

  if (!voorstellen.length) {
    melding("Er kwamen geen bruikbare regels uit dit bestand.", "fout");
    stap = tabel ? "koppelen" : "kies";
    return meld();
  }

  voorstellen.sort((a, b) => b.transactie.datum.localeCompare(a.transactie.datum));
  stap = "controleren";
  meld();
}

/* ---------------------------------------------------------------
   Welke regels staan er al in?
   ---------------------------------------------------------------
   Komt een regel rechtstreeks van de bank, dan heeft hij een kenmerk
   dat de bank zelf heeft gegeven. Dat is hard bewijs: hetzelfde kenmerk
   is dezelfde boeking, ook als de omschrijving later anders is gaan
   luiden. Alleen zonder zo'n kenmerk vallen we terug op gokken op dag,
   bedrag en het begin van de omschrijving.
   --------------------------------------------------------------- */
function markeerDubbel() {
  const kenmerken = new Set(state.transacties.flatMap(t => [t.bankRef, t.spiegelRef]).filter(Boolean));

  for (const v of voorstellen) {
    const t = v.transactie;

    /* De andere kant van een verhuizing in deze zelfde ronde: geen
       nieuwe boeking, en ook niet "stond er al in" — het is een eigen
       geval, en zo staat het er ook. */
    if (v.spiegel) { v.dubbel = false; v.kies = false; continue; }

    if (t.bankRef && kenmerken.has(t.bankRef)) {
      v.dubbel = true;
    } else if (verhuizingBestaatAl(t, state.transacties)) {
      /* De andere kant kwam in een eerdere ronde al binnen. Die had zijn
         eigen kenmerk, dus daarop herken je hem niet — wel aan dezelfde
         twee rekeningen, hetzelfde bedrag, bijna dezelfde dag. */
      v.dubbel = true;
    } else if (t.bankRef) {
      v.dubbel = false;
    } else {
      v.dubbel = state.transacties.some(bestaand => {
        if (bestaand.datum !== t.datum) return false;
        if (Math.abs((Number(bestaand.bedrag) || 0) - t.bedrag) >= 0.005) return false;
        if ((bestaand.soort === "inkomst") !== (t.soort === "inkomst")) return false;

        const a = normaliseer(bestaand.omschrijving);
        const b = normaliseer(t.omschrijving);
        if (!a || !b) return true;                     // geen naam: dan telt dag en bedrag
        const lengte = Math.min(12, a.length, b.length);
        return lengte >= 4 && a.slice(0, lengte) === b.slice(0, lengte);
      });
    }
    if (v.dubbel) v.kies = false;
  }
}

/* ---------------------------------------------------------------
   Rechtstreeks bij de bank ophalen
   ---------------------------------------------------------------
   Levert precies hetzelfde op als een bestand inlezen: een lijst
   voorstellen die jij eerst nakijkt. Het verschil is dat de bank een
   eigen kenmerk per boeking meestuurt, zodat dubbel binnenhalen echt
   onmogelijk wordt in plaats van onwaarschijnlijk.
   --------------------------------------------------------------- */
async function haalVanBank() {
  if (!eisBewerkrecht()) return;

  /* Een week terug vanaf de vorige keer: banken boeken wel eens met
     vertraging, en een regel die we al hebben valt er toch uit. */
  let vanaf = null;
  if (Bank.bank.laatst) {
    vanaf = new Date(Bank.bank.laatst - 7 * 86400_000).toISOString().slice(0, 10);
  }

  meld();
  let uit;

  /* Heeft de app zelf al opgehaald, dan gebruiken we dat. Nog een ronde
     bij je bank zou niets nieuws opleveren en telt wel mee in het
     handjevol rondes dat je per dag krijgt. */
  if (Bank.bank.wachtend.length) {
    uit = { transacties: Bank.bank.wachtend, afgekapt: false };
  } else {
    try {
      uit = await Bank.haalTransacties({ vanaf, alles: !Bank.bank.laatst });
    } catch (fout) {
      melding(fout.message, "fout");
      return meld();
    }
  }

  if (!uit.transacties.length) {
    melding("Er stonden geen nieuwe boekingen klaar.", "goed");
    return meld();
  }

  /* Eerst kijken wat er tussen je eigen rekeningen verhuisde. Zonder
     dit werd een storting op je spaarrekening een uitgave én een
     inkomst — zie overboeking.js. */
  const rijen = herkenVerhuizingen(uit.transacties, {
    rekeningen: state.rekeningen,
    gevolgd: Bank.bank.rekeningen,
  });

  voorstellen = rijen.map(r => {
    const omschrijving = r.omschrijving || r.tegenpartij || "Bankboeking";

    if (r.verhuizing) {
      return {
        transactie: {
          datum: r.datum || vandaagISO(),
          bedrag: Math.abs(Number(r.bedrag) || 0),
          soort: r.verhuizing.soort,
          omschrijving,
          categorie: "",
          potje: "",
          rekening: r.verhuizing.van,
          naarRekening: r.verhuizing.naar,
          bankRef: r.ref || "",
          /* Het kenmerk van de andere kant, zodat die bij een volgende
             ronde niet alsnog als losse boeking binnenkomt. */
          spiegelRef: r.spiegelRef || "",
          tegenIban: r.iban || "",
        },
        leersleutel: r.tegenpartij || omschrijving,
        /* Waar hij binnenkwam en welke kant op, zodat je de soort hier
           nog kunt bijstellen zonder dat de richting verloren gaat. */
        hier: r.appRekening || rekeningKeuze,
        richting: r.soort === "inkomst" ? "bij" : "af",
        dubbel: false,
        /* De andere kant van een verhuizing die er al tussen staat. Die
           wordt geen tweede boeking: dan zou het saldo van allebei je
           rekeningen dubbel verschuiven. */
        spiegel: !!r.spiegel,
        kies: !r.spiegel,
      };
    }

    const soort = r.soort === "inkomst" ? "inkomst" : "uitgave";
    const categorie = raadCategorie(omschrijving, soort, r.tegenpartij);
    return {
      transactie: {
        datum: r.datum || vandaagISO(),
        bedrag: Math.abs(Number(r.bedrag) || 0),
        soort,
        omschrijving,
        categorie,
        potje: soort === "uitgave" ? raadPotje(omschrijving, categorie, r.tegenpartij) : "",
        /* Elke boeking op de rekening waar hij vandaan komt. Lees je er
           twee uit, dan is één gezamenlijke keuze voor allebei fout. */
        rekening: r.appRekening || rekeningKeuze,
        /* Het kenmerk van de bank. Hierop ontdubbelen we voortaan. */
        bankRef: r.ref || "",
        /* De rekening van de tegenpartij. Bewaard, zodat later nog na te
           gaan is waar iets heen ging — ook als je die rekening pas
           achteraf aan je boekhouding toevoegt. */
        tegenIban: r.iban || "",
      },
      /* De naam van de tegenpartij is een veel betere haak om op te
         leren dan de volledige omschrijving. */
      leersleutel: r.tegenpartij || omschrijving,
      hier: r.appRekening || rekeningKeuze,
      richting: soort === "inkomst" ? "bij" : "af",
      dubbel: false,
      kies: true,
    };
  }).filter(v => v.transactie.bedrag > 0);

  markeerDubbel();
  voorstellen.sort((a, b) => b.transactie.datum.localeCompare(a.transactie.datum));

  const nieuw = voorstellen.filter(v => !v.dubbel).length;
  if (uit.afgekapt) {
    melding("Er was meer dan in één ronde paste. Haal zo nog een keer op.", "let-op");
  }
  melding(nieuw
    ? `${nieuw} nieuwe ${nieuw === 1 ? "boeking" : "boekingen"} gevonden.`
    : "Alles stond er al in.", "goed");

  stap = "controleren";
  meld();
}


/* Datums komen in alle smaken binnen. */
function leesDatum(waarde) {
  const s = String(waarde || "").trim();
  if (!s) return null;

  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;

  const stukken = s.split(/[-/.]/).map(d => d.trim());
  if (stukken.length === 3) {
    let [a, b, c] = stukken;
    if (a.length === 4) return `${a}-${b.padStart(2, "0")}-${c.padStart(2, "0")}`;
    if (c.length === 2) c = "20" + c;
    return `${c}-${b.padStart(2, "0")}-${a.padStart(2, "0")}`;
  }
  return null;
}

/* Bankbedragen: "1.234,56", "-12.34", "+ 12,50", "12,50 EUR". */
function leesBankBedrag(waarde) {
  let s = String(waarde || "").replace(/[^\d,.\-+]/g, "").trim();
  if (!s) return null;

  const negatief = s.startsWith("-");
  s = s.replace(/^[+-]/, "");

  const komma = s.lastIndexOf(",");
  const punt = s.lastIndexOf(".");
  if (komma > -1 && punt > -1) {
    if (komma > punt) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (komma > -1) {
    s = s.replace(/\./g, "").replace(",", ".");
  }

  const n = Number(s);
  if (!isFinite(n)) return null;
  return negatief ? -n : n;
}

/* ---------------------------------------------------------------
   Toevoegen
   --------------------------------------------------------------- */
async function toevoegen() {
  if (!eisBewerkrecht()) return;
  /* Een verhuizing die in dit rijtje al voorkomt — omdat je ook de
     andere kant aanvinkte — gaat er maar één keer in. Anders schoof het
     saldo van beide rekeningen dubbel. */
  const lijst = [];
  /* Las een huisgenoot dezelfde rekening in terwijl jij aan het nakijken
     was, dan staat een deel er inmiddels. Het kenmerk van de bank is
     hard bewijs, dus die slaan we alsnog over. */
  const erIn = new Set(state.transacties.flatMap(t => [t.bankRef, t.spiegelRef]).filter(Boolean));
  const gekozen = voorstellen.filter(x => x.kies && !erIn.has(x.transactie.bankRef));
  /* De afschrijving eerst: die draagt ook het kenmerk van de andere kant. */
  for (const v of [...gekozen.filter(x => !x.spiegel), ...gekozen.filter(x => x.spiegel)]) {
    if (verhuizingBestaatAl(v.transactie, lijst)) continue;
    lijst.push(v.transactie);
  }
  if (!lijst.length) {
    if (voorstellen.some(x => x.kies)) { melding("Die stonden er inmiddels al in.", "goed"); markeerDubbel(); meld(); }
    return;
  }

  await bewaarVeelTransacties(lijst);

  /* Nu is er écht iets met die boekingen gebeurd. Dat is het moment dat
     telt voor "je hebt al zoveel dagen niets opgehaald" — ophalen
     alleen zegt niets als het daarna blijft liggen. En wat klaarstond
     is daarmee afgehandeld. */
  await Bank.zetVerwerkt();

  melding(`${lijst.length} boekingen toegevoegd.`, "goed");
  herstart();
  ga(eenvoudig() ? "#/start" : "#/maand");
}
