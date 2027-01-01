/* =====================================================================
   GELDZAKEN — rekeningen en vermogen
   =====================================================================
   Wat staat er waar, en hoe ontwikkelt dat zich? Het saldo van een
   rekening rekent de app uit: beginsaldo plus alles wat erop en eraf
   ging. Klopt dat niet, dan tik je op het bedrag en vul je in wat er
   echt staat. Het verschil gaat in het startbedrag, of wordt een
   correctieboeking als je wilt terugzien dat er iets gemist was.

   Lees je je bank uit, dan staat hier ook welke bankrekening op welke
   rekening uitkomt, en wat de bank zelf als saldo noemt. Zo zie je in
   één oogopslag of de app nog klopt met de werkelijkheid.
   ===================================================================== */

import { esc, geld, lijn, melding, bevestig, dialoog, leesBedrag,
         maandLabel, vandaagISO, datumNL } from "../util.js";
import { state, meld, legeRekening, bewaarRekening, wisRekening,
         legeTransactie, bewaarTransactie, wisTransactie } from "../store.js";
import * as Bank from "../bank.js";
import { vermoedelijkeVerhuizingen, voegSamen, kaalIban } from "../overboeking.js";
import { rekeningenMetSaldo, vermogen, vermogenVerloop, rekeningSaldo } from "../bereken.js";
import { leeg } from "./onderdelen.js";
import { KLEUREN } from "../data/standaard.js";
import { eisBewerkrecht } from "../app.js";

export const titel = () => "Rekeningen";
export const ondertitel = () => "Wat staat er waar";
export const terugknop = true;

export const kopActies = () => `<button class="icoonknop" data-nieuw aria-label="Nieuwe rekening">＋</button>`;

const SOORTEN_REKENING = {
  betaal:   { label: "Betaalrekening", icoon: "💳" },
  spaar:    { label: "Spaarrekening",  icoon: "🏦" },
  beleggen: { label: "Beleggen",       icoon: "📈" },
  contant:  { label: "Contant",        icoon: "💵" },
  schuld:   { label: "Schuld of krediet", icoon: "📉" },
};

/* ---------------------------------------------------------------
   Tekenen
   --------------------------------------------------------------- */
const bankLabel = b => b.naam && b.iban ? `${b.naam} · ${kortIban(b.iban)}` : (b.iban || b.naam || "Bankrekening");
const kortIban = iban => {
  const k = kaalIban(iban);
  return k.length > 8 ? `${k.slice(0, 4)} ··${k.slice(-4)}` : k;
};

/* Bankrekeningen die je volgt maar die nog nergens op uitkomen — of op
   een rekening die je inmiddels hebt weggegooid. */
const losseBankrekeningen = () =>
  Bank.bank.rekeningen.filter(b => !state.rekeningen.some(r => r.id === b.appRekening));

const gekoppeldAan = appId => Bank.bank.rekeningen.filter(b => b.appRekening === appId);

function signalen() {
  const uit = [];

  for (const b of losseBankrekeningen()) {
    uit.push(`
      <button class="signaal signaal--let-op signaal--klik" data-bank-koppel="${esc(b.id)}">
        <span class="signaal__icoon" aria-hidden="true">🔗</span>
        <span>
          <span class="signaal__titel">${esc(bankLabel(b))} hangt nog nergens aan</span>
          <span class="signaal__tekst">Kies op welke rekening hieronder de boekingen van deze bankrekening komen.</span>
        </span>
        <span class="signaal__pijl dof" aria-hidden="true">›</span>
      </button>`);
  }

  const paren = vermoedelijkeVerhuizingen(state.transacties, state.rekeningen, Bank.bank.rekeningen);
  if (paren.length) {
    uit.push(`
      <button class="signaal signaal--let-op signaal--klik" data-verhuizingen>
        <span class="signaal__icoon" aria-hidden="true">⇄</span>
        <span>
          <span class="signaal__titel">${paren.length === 1 ? "1 overboeking" : `${paren.length} overboekingen`} tussen je eigen rekeningen dubbel geteld</span>
          <span class="signaal__tekst">Ze staan nu als inkomst én uitgave, waardoor je inkomen en uitgaven te hoog lijken. Tik om ze recht te zetten.</span>
        </span>
        <span class="signaal__pijl dof" aria-hidden="true">›</span>
      </button>`);
  }
  return uit.join("");
}

function bankRegel(r) {
  const banken = gekoppeldAan(r.id);
  if (!banken.length) return "";
  const stand = Bank.bankSaldoVan(r.id);
  const verschil = stand ? Math.round((stand.bedrag - r.saldo) * 100) / 100 : 0;
  const klopt = stand && Math.abs(verschil) < 0.005;

  return `
    <span class="rij__sub rekbank">
      🔗 ${esc(banken.map(b => kortIban(b.iban) || b.naam || "bank").join(" + "))}
      ${stand ? ` · bank ${geld(stand.bedrag)}${stand.datum ? ` (${esc(datumNL(stand.datum, { kort: true, metJaar: false }))})` : ""}
        ${klopt ? `<span class="rekbank__goed">klopt ✓</span>`
                : `<span class="rekbank__mis">${geld(verschil, { teken: true })} verschil</span>`}` : ""}
    </span>`;
}

export function html() {
  const rekeningen = rekeningenMetSaldo(state);
  if (!rekeningen.length) {
    return `
      ${signalen()}
      ${leeg({
        icoon: "🏦",
        titel: "Nog geen rekeningen",
        tekst: Bank.bank.rekeningen.length
          ? "Maak voor elke bankrekening die je uitleest een rekening aan — of tik hierboven, dan doet de app het voor je."
          : "Zet je betaalrekening en spaarrekening erin, dan houdt de app je vermogen vanzelf bij.",
      })}
      <button class="knop knop--primair knop--breed" data-nieuw>Rekening toevoegen</button>`;
  }

  const totaal = vermogen(state);
  const verloop = vermogenVerloop(state, 12);
  const eersteMaand = verloop[0];
  const groei = totaal - eersteMaand.waarde;
  const metBank = Bank.gekoppeld() && Bank.bank.rekeningen.length;

  return `
    <div class="hero" style="margin-bottom:14px">
      <div class="hero__label">Vermogen</div>
      <div class="hero__bedrag">${geld(totaal)}</div>
      <div class="hero__bij">
        ${groei >= 0 ? "▲" : "▼"} ${geld(Math.abs(groei))} sinds ${esc(maandLabel(eersteMaand.maand, { kort: true }))}
      </div>
      <div style="margin-top:14px">${lijn(verloop, { kleur: groei >= 0 ? "var(--accent)" : "var(--uitgave)" })}</div>
    </div>

    ${signalen()}

    <div class="lijst">
      ${rekeningen.map(r => `
        <div class="rij">
          <span class="rij__icoon" style="background:color-mix(in srgb, ${esc(r.kleur || "#5b8dff")} 20%, var(--vlak-diep))">
            ${esc(SOORTEN_REKENING[r.soort]?.icoon || "💳")}
          </span>
          <span class="rij__midden" data-bewerk="${esc(r.id)}" style="cursor:pointer">
            <span class="rij__titel">${esc(r.naam)} ${r.standaard ? `<span class="label">standaard</span>` : ""}</span>
            <span class="rij__sub">
              ${esc(SOORTEN_REKENING[r.soort]?.label || "")}
              ${r.iban && !gekoppeldAan(r.id).length ? ` · ${esc(r.iban)}` : ""}
              ${r.telMee === false ? " · telt niet mee" : ""}
            </span>
            ${bankRegel(r)}
          </span>
          <button class="rij__rechts saldoknop" data-bijwerken="${esc(r.id)}" aria-label="Saldo van ${esc(r.naam)} aanpassen">
            <span class="rij__bedrag ${r.saldo < 0 ? "af" : ""}">${geld(r.saldo)}</span>
            <span class="saldoknop__actie">aanpassen</span>
          </button>
        </div>`).join("")}
    </div>

    <button class="knop knop--primair knop--breed" data-nieuw style="margin-top:16px">Rekening toevoegen</button>
    ${metBank ? `<button class="knop knop--rand knop--breed" data-standen style="margin-top:8px">Saldo's ophalen bij je bank</button>` : ""}

    <p class="veld__hint" style="margin-top:14px">
      ${metBank
        ? "🔗 laat zien welke bankrekening op welke rekening uitkomt. Tik op een rekening om dat of het startbedrag te veranderen. "
          + "Wijkt het saldo af van wat je bank zegt, dan mist er vaak nog een boeking: haal eerst op en kijk na. "
          + "Klopt het daarna nog niet, tik dan op het bedrag."
        : "Klopt een saldo niet? Tik op het bedrag en vul in wat er echt staat. "
          + "Het startbedrag verander je door op de rekening zelf te tikken."}
    </p>`;
}

/* ---------------------------------------------------------------
   Koppelen
   --------------------------------------------------------------- */
export function koppel(wortel) {
  document.querySelector(".kop [data-nieuw]")?.addEventListener("click", () => bewerkRekening(null));

  wortel.addEventListener("click", async e => {
    if (e.target.closest("[data-nieuw]")) return bewerkRekening(null);

    const bewerk = e.target.closest("[data-bewerk]");
    if (bewerk) return bewerkRekening(state.rekeningen.find(r => r.id === bewerk.dataset.bewerk));

    const bij = e.target.closest("[data-bijwerken]");
    if (bij) return werkSaldoBij(state.rekeningen.find(r => r.id === bij.dataset.bijwerken));

    const bankKoppel = e.target.closest("[data-bank-koppel]");
    if (bankKoppel) return koppelBankrekening(bankKoppel.dataset.bankKoppel);

    if (e.target.closest("[data-verhuizingen]")) return zetVerhuizingenRecht();

    const standen = e.target.closest("[data-standen]");
    if (standen) {
      standen.disabled = true;
      standen.textContent = "Bezig…";
      try {
        const aantal = await Bank.haalSaldi();
        melding(aantal
          ? "Saldo's van je bank opgehaald."
          : Bank.dienstVerouderd()
            ? "Je bankdienst is te oud om saldo's te geven. Zet bank/worker.js opnieuw neer."
            : "Je bank gaf geen saldo's terug.", aantal ? "goed" : "fout");
      } catch (fout) {
        melding(fout.message || "Ophalen lukte niet.", "fout");
      }
      meld();
    }
  });
}

/* ---------------------------------------------------------------
   Een bankrekening ergens aan hangen
   ---------------------------------------------------------------
   Kiezen uit wat er is, of meteen een nieuwe rekening maken met de
   naam, IBAN en soort die de bank opgeeft.
   --------------------------------------------------------------- */
async function koppelBankrekening(bankId) {
  if (!eisBewerkrecht()) return;
  const b = Bank.bank.rekeningen.find(x => x.id === bankId);
  if (!b) return;

  /* Wat het meest voor de hand ligt bovenaan: dezelfde IBAN, dan
     dezelfde soort. */
  const zelfde = Bank.rekeningMetIban(b.iban);

  const keuze = await dialoog({
    titel: "Waar komt deze op uit?",
    inhoud: `
      <p class="dialoog__tekst">
        Boekingen van <strong>${esc(bankLabel(b))}</strong> komen op de rekening die je hier kiest.
        Het saldo daarvan volgt dan wat er bij je bank gebeurt.
      </p>
      <div class="lijst">
        ${state.rekeningen.map(r => `
          <button class="rij" data-kies="${esc(r.id)}">
            <span class="rij__icoon">${esc(SOORTEN_REKENING[r.soort]?.icoon || "💳")}</span>
            <span class="rij__midden">
              <span class="rij__titel">${esc(r.naam)}${zelfde?.id === r.id ? ` <span class="label">zelfde IBAN</span>` : ""}</span>
              <span class="rij__sub">${esc(SOORTEN_REKENING[r.soort]?.label || "")}${gekoppeldAan(r.id).length ? " · heeft al een bankrekening" : ""}</span>
            </span>
          </button>`).join("")}
        <button class="rij" data-kies="nieuw">
          <span class="rij__icoon">＋</span>
          <span class="rij__midden">
            <span class="rij__titel">Nieuwe rekening hiervoor maken</span>
            <span class="rij__sub">${esc(b.soort === "spaar" ? "Als spaarrekening" : "Als betaalrekening")}, met de naam en IBAN van je bank</span>
          </span>
        </button>
      </div>`,
    knoppen: [{ label: "Annuleren", waarde: null }],
    opOpenen: (laag, sluit) => {
      laag.addEventListener("click", e => {
        const rij = e.target.closest("[data-kies]");
        if (rij) sluit(rij.dataset.kies);
      });
    },
  });
  if (!keuze) return;

  let doel = state.rekeningen.find(r => r.id === keuze);
  if (keuze === "nieuw") {
    doel = legeRekening({
      naam: b.naam || (b.soort === "spaar" ? "Spaarrekening" : "Betaalrekening"),
      soort: b.soort || "betaal",
      iban: b.iban || "",
      standaard: !state.rekeningen.length,
    });
    await bewaarRekening(doel);
  } else if (doel && !doel.iban && b.iban) {
    /* Met de IBAN erbij herkent de app overboekingen naar deze rekening
       ook vanaf een andere rekening. */
    await bewaarRekening({ ...doel, iban: b.iban });
  }
  if (!doel) return;

  await Bank.koppelAanRekening(b.id, doel.id);
  melding(`${bankLabel(b)} komt nu op ${doel.naam}.`, "goed");
  meld();
}

/* ---------------------------------------------------------------
   Overboekingen die als inkomst én uitgave binnenkwamen
   ---------------------------------------------------------------
   Van vóór de app ze herkende: een uitgave op de ene rekening en een
   inkomst van hetzelfde bedrag op een andere, binnen een paar dagen.
   Je ziet ze allemaal, vinkt uit wat toch iets anders was, en de rest
   wordt één boeking die geld verplaatst. Wat je uitvinkte vragen we
   niet opnieuw.
   --------------------------------------------------------------- */
async function zetVerhuizingenRecht() {
  if (!eisBewerkrecht()) return;
  const paren = vermoedelijkeVerhuizingen(state.transacties, state.rekeningen, Bank.bank.rekeningen);
  if (!paren.length) return melding("Er staat niets meer dubbel.", "goed");

  const naam = id => state.rekeningen.find(r => r.id === id)?.naam || "?";
  const WAT = { sparen: "telt als sparen", opname: "telt als opname uit sparen", overboeking: "telt nergens mee" };
  const gekozen = new Set(paren.map((_, i) => i));

  const klaar = await dialoog({
    titel: "Overboekingen rechtzetten",
    breed: true,
    inhoud: `
      <p class="dialoog__tekst">
        Dit lijkt geld dat van de ene naar de andere eigen rekening ging. Nu staat het
        er twee keer: als uitgave én als inkomst. Rechtgezet wordt elk paar één overboeking —
        je saldo's blijven gelijk, maar je inkomen en uitgaven kloppen weer.
        Vink uit wat toch iets anders was.
      </p>
      <div class="lijst">
        ${paren.map((p, i) => `
          <button class="rij" data-kies="${i}" aria-pressed="true">
            <span class="rij__icoon">⇄</span>
            <span class="rij__midden">
              <span class="rij__titel">${esc(naam(p.van))} → ${esc(naam(p.naar))}</span>
              <span class="rij__sub">${esc(datumNL(p.af.datum, { kort: true }))} · ${esc(p.af.omschrijving || p.bij.omschrijving || "")}</span>
              <span class="rij__sub">${esc(WAT[p.soort])}</span>
            </span>
            <span class="rij__rechts">
              <span class="rij__bedrag">${geld(p.bedrag)}</span>
              <span data-vink>✓</span>
            </span>
          </button>`).join("")}
      </div>`,
    knoppen: [
      { label: "Annuleren", waarde: null },
      { label: "Rechtzetten", soort: "primair", waardeUit: () => [...gekozen] },
    ],
    opOpenen: laag => {
      laag.addEventListener("click", e => {
        const rij = e.target.closest("[data-kies]");
        if (!rij) return;
        const i = Number(rij.dataset.kies);
        if (gekozen.has(i)) gekozen.delete(i); else gekozen.add(i);
        rij.setAttribute("aria-pressed", String(gekozen.has(i)));
        rij.querySelector("[data-vink]").textContent = gekozen.has(i) ? "✓" : "";
      });
    },
  });
  if (!klaar) return;

  let samen = 0;
  for (let i = 0; i < paren.length; i++) {
    const p = paren[i];
    if (gekozen.has(i)) {
      await bewaarTransactie(voegSamen(p));
      await wisTransactie(p.bij.id);
      samen++;
    } else {
      /* Je zei dat het iets anders was: niet nog eens vragen. */
      await bewaarTransactie({ ...p.af, geenVerhuizing: true });
    }
  }
  melding(samen
    ? `${samen === 1 ? "1 overboeking" : `${samen} overboekingen`} rechtgezet.`
    : "Niets veranderd; deze vragen we niet opnieuw.", "goed");
}

/* Optellen met kommagetallen laat kruimels achter; een saldo hoort op
   hele centen uit te komen. */
const centen = b => Math.round(b * 100) / 100;

/* Het cijfertoetsenbord van een iPhone heeft geen minteken. Sta je rood,
   dan moet je dat toch kunnen invullen: vandaar de knop ervoor. */
const saldoVeld = (id, waarde) => `
  <div class="saldoveld">
    <button type="button" class="knop" data-plusmin="${id}" aria-label="Plus of min">＋/−</button>
    <input type="text" id="${id}" inputmode="decimal" value="${String(centen(Number(waarde) || 0)).replace(".", ",")}">
  </div>`;

function koppelPlusMin(laag) {
  laag.addEventListener("click", e => {
    const knop = e.target.closest("[data-plusmin]");
    if (!knop) return;
    const veld = laag.querySelector("#" + knop.dataset.plusmin);
    veld.value = /^\s*[-−]/.test(veld.value) ? veld.value.replace(/^\s*[-−]\s*/, "") : "-" + veld.value.trim();
    veld.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/* ---------------------------------------------------------------
   Saldo gelijkzetten met de bank
   --------------------------------------------------------------- */
async function werkSaldoBij(rekening) {
  if (!rekening || !eisBewerkrecht()) return;
  const berekend = rekeningSaldo(state, rekening.id);
  /* Weet de bank het, dan staat dat al klaar. */
  const stand = Bank.bankSaldoVan(rekening.id);
  const voorstel = stand ? stand.bedrag : berekend;

  const uitkomst = await dialoog({
    titel: `Saldo van ${rekening.naam}`,
    inhoud: `
      <p class="dialoog__vraag">Volgens de app staat er <strong>${geld(berekend)}</strong>.
        ${stand ? `Je bank zei${stand.datum ? ` op ${esc(datumNL(stand.datum, { kort: true }))}` : ""}: <strong>${geld(stand.bedrag)}</strong>.` : "Wat zegt je bank?"}</p>
      ${stand ? `<p class="dialoog__tekst">Mist er nog een boeking? Haal dan eerst op en kijk na —
        een correctie maakt het saldo goed, maar zegt niet wáár het geld heen ging.</p>` : ""}
      <div class="veld">
        <label for="wsaldo">Werkelijk saldo</label>
        ${saldoVeld("wsaldo", voorstel)}
      </div>
      <div>
        <span class="veld__label">Waar laten we het verschil?</span>
        ${[["start", "In het startbedrag", "Er komt geen boeking bij en je inkomsten en uitgaven blijven gelijk. Meestal wat je wilt."],
           ["boeking", "Als correctie van vandaag", "Telt mee als inkomst of uitgave. Kies dit als er onderweg iets gemist is."]].map(([id, t, u], i) => `
          <label class="schakelrij" style="cursor:pointer">
            <span class="schakelrij__tekst">
              <span class="schakelrij__titel">${t}</span>
              <span class="schakelrij__uitleg">${u}</span>
            </span>
            <input type="radio" name="whoe" value="${id}" ${i ? "" : "checked"} style="width:22px;height:22px;flex:none;accent-color:var(--accent)">
          </label>`).join("")}
      </div>`,
    knoppen: [
      { label: "Annuleren", waarde: null },
      {
        label: "Gelijkzetten", soort: "primair",
        waardeUit: laag => {
          const waarde = leesBedrag(laag.querySelector("#wsaldo").value);
          if (waarde == null) { melding("Vul een bedrag in.", "fout"); return undefined; }
          return { bedrag: waarde, hoe: laag.querySelector("input[name=whoe]:checked")?.value };
        },
      },
    ],
    opOpenen: laag => { koppelPlusMin(laag); laag.querySelector("#wsaldo")?.select(); },
  });

  if (!uitkomst) return;
  const nieuw = uitkomst.bedrag;
  /* Terwijl je typte kan er een boeking zijn bijgekomen, van de bank of
     van een huisgenoot. Dus opnieuw kijken wat er nu staat. */
  const actueel = state.rekeningen.find(r => r.id === rekening.id);
  if (!actueel) return melding("Deze rekening is intussen verwijderd.", "fout");
  const verschil = centen(nieuw - rekeningSaldo(state, rekening.id));
  if (Math.abs(verschil) < 0.005) return melding("Het klopt al.", "goed");

  if (uitkomst.hoe !== "boeking") {
    const beginsaldo = centen((Number(actueel.beginsaldo) || 0) + verschil);
    await bewaarRekening({ ...actueel, beginsaldo });
    return melding(`Saldo staat op ${geld(nieuw)}. Het startbedrag is nu ${geld(beginsaldo)}.`, "goed");
  }

  await bewaarTransactie(legeTransactie({
    datum: vandaagISO(),
    bedrag: Math.abs(verschil),
    soort: verschil > 0 ? "inkomst" : "uitgave",
    omschrijving: "Correctie saldo",
    categorie: verschil > 0 ? "cat-extra" : "cat-overig",
    rekening: rekening.id,
    notitie: `Bijgesteld van ${geld(berekend)} naar ${geld(nieuw)}.`,
  }));
  melding(`Saldo gelijkgezet (${geld(verschil, { teken: true })}).`, "goed");
}

/* ---------------------------------------------------------------
   Rekening toevoegen of aanpassen
   --------------------------------------------------------------- */
async function bewerkRekening(bestaand) {
  if (!eisBewerkrecht()) return;
  const r = bestaand ? { ...bestaand } : legeRekening();
  const nieuw = !bestaand;

  const uitkomst = await dialoog({
    titel: nieuw ? "Nieuwe rekening" : r.naam,
    onderaan: true,
    inhoud: `
      <div class="veld">
        <label for="rnaam">Naam</label>
        <input type="text" id="rnaam" value="${esc(r.naam)}" placeholder="Betaalrekening, spaarpot…">
      </div>
      <div class="veld">
        <label for="rsoort">Soort</label>
        <select id="rsoort">
          ${Object.entries(SOORTEN_REKENING).map(([id, s]) =>
            `<option value="${id}" ${r.soort === id ? "selected" : ""}>${esc(s.icoon)} ${esc(s.label)}</option>`).join("")}
        </select>
      </div>
      <div class="veld">
        <label for="rbegin">${nieuw ? "Wat staat er nu op?" : "Startbedrag"}</label>
        ${saldoVeld("rbegin", r.beginsaldo)}
        <div class="veld__hint" id="rstand">${nieuw
          ? "Hier rekent de app mee verder. Lees je daarna oudere boekingen in, dan kun je het saldo met één tik weer gelijkzetten."
          : ""}</div>
      </div>
      <div class="veld">
        <label for="riban">IBAN of omschrijving</label>
        <input type="text" id="riban" value="${esc(r.iban || "")}" placeholder="optioneel">
      </div>
      <div class="veld">
        <span class="veld__label">Kleur</span>
        <div class="kleuren" id="rkleuren">
          ${KLEUREN.map(k => `<button type="button" data-kleur="${esc(k)}" style="background:${esc(k)}" aria-pressed="${k === r.kleur}" aria-label="Kleur"></button>`).join("")}
        </div>
      </div>
      <div class="schakelrij">
        <span class="schakelrij__tekst">
          <span class="schakelrij__titel">Standaardrekening</span>
          <span class="schakelrij__uitleg">Deze staat vooringevuld bij een nieuwe boeking.</span>
        </span>
        <label class="schakelaar">
          <input type="checkbox" id="rstandaard" ${r.standaard ? "checked" : ""}>
          <span class="schakelaar__spoor"></span>
        </label>
      </div>
      <div class="schakelrij">
        <span class="schakelrij__tekst">
          <span class="schakelrij__titel">Meetellen in je vermogen</span>
          <span class="schakelrij__uitleg">Zet uit voor bijvoorbeeld een zakelijke rekening.</span>
        </span>
        <label class="schakelaar">
          <input type="checkbox" id="rtelmee" ${r.telMee !== false ? "checked" : ""}>
          <span class="schakelaar__spoor"></span>
        </label>
      </div>
      ${Bank.bank.rekeningen.length ? `
        <div class="veld">
          <span class="veld__label">Bankrekening</span>
          <div class="lijst" id="rbank">
            ${Bank.bank.rekeningen.map(b => {
              const hier = b.appRekening === r.id;
              const elders = !hier && state.rekeningen.find(x => x.id === b.appRekening);
              return `
                <button type="button" class="rij" data-bankkies="${esc(b.id)}" aria-pressed="${hier}">
                  <span class="rij__icoon">🔗</span>
                  <span class="rij__midden">
                    <span class="rij__titel">${esc(b.naam || b.iban || "Bankrekening")}</span>
                    <span class="rij__sub">${esc(b.iban || "")}${elders ? ` · nu op ${esc(elders.naam)}` : ""}</span>
                  </span>
                  <span class="rij__rechts" data-vink>${hier ? "✓" : ""}</span>
                </button>`;
            }).join("")}
          </div>
          <span class="veld__hint">Boekingen van wat je aanvinkt komen op deze rekening.</span>
        </div>` : ""}
      ${nieuw ? "" : `<button class="knop knop--rand knop--breed" data-verwijder style="margin-top:12px">Rekening verwijderen</button>`}`,
    knoppen: [
      { label: "Annuleren", waarde: null },
      {
        label: "Opslaan", soort: "primair",
        waardeUit: laag => {
          const naam = laag.querySelector("#rnaam").value.trim();
          if (!naam) { melding("Geef de rekening een naam.", "fout"); return undefined; }
          return {
            ...r,
            naam,
            soort: laag.querySelector("#rsoort").value,
            beginsaldo: leesBedrag(laag.querySelector("#rbegin").value) || 0,
            iban: laag.querySelector("#riban").value.trim(),
            kleur: laag.querySelector("[data-kleur][aria-pressed=true]")?.dataset.kleur || r.kleur,
            standaard: laag.querySelector("#rstandaard").checked,
            telMee: laag.querySelector("#rtelmee").checked,
            _bank: [...laag.querySelectorAll("[data-bankkies][aria-pressed=true]")].map(k => k.dataset.bankkies),
          };
        },
      },
    ],
    opOpenen: (laag, sluit) => {
      koppelPlusMin(laag);
      /* Laten zien wat het startbedrag met je saldo doet, terwijl je typt. */
      if (!nieuw) {
        const bewegingen = centen(rekeningSaldo(state, r.id) - (Number(r.beginsaldo) || 0));
        const veld = laag.querySelector("#rbegin"), stand = laag.querySelector("#rstand");
        const toon = () => {
          const begin = leesBedrag(veld.value) || 0;
          stand.innerHTML = `Wat er al op stond toen je begon. Met ${geld(bewegingen, { teken: true })} aan boekingen is je saldo nu <strong>${geld(centen(begin + bewegingen))}</strong>.`;
        };
        veld.addEventListener("input", toon);
        toon();
      }

      laag.querySelector("#rbank")?.addEventListener("click", e => {
        const knop = e.target.closest("[data-bankkies]");
        if (!knop) return;
        const aan = knop.getAttribute("aria-pressed") !== "true";
        knop.setAttribute("aria-pressed", String(aan));
        knop.querySelector("[data-vink]").textContent = aan ? "✓" : "";
      });

      laag.querySelector("#rkleuren")?.addEventListener("click", e => {
        const knop = e.target.closest("[data-kleur]");
        if (!knop) return;
        laag.querySelectorAll("[data-kleur]").forEach(k => k.setAttribute("aria-pressed", String(k === knop)));
      });

      laag.querySelector("[data-verwijder]")?.addEventListener("click", async () => {
        const aantal = state.transacties.filter(t => t.rekening === r.id || t.naarRekening === r.id).length;
        const zeker = await bevestig(
          aantal
            ? `Er hangen ${aantal} boekingen aan "${r.naam}". Die blijven staan, maar horen daarna bij geen rekening meer.`
            : `"${r.naam}" wordt verwijderd.`,
          { bevestigLabel: "Verwijderen", gevaar: true });
        if (!zeker) return;
        await wisRekening(r.id);
        melding("Rekening verwijderd.");
        sluit(null);
      });

      if (nieuw) setTimeout(() => laag.querySelector("#rnaam")?.focus(), 60);
    },
  });

  if (!uitkomst) return;
  const { _bank: bankKeuze = [], ...rekening } = uitkomst;

  /* Een gekoppelde bankrekening zonder IBAN hier: neem die van de bank
     over, dan herkent de app overboekingen naar deze rekening ook. */
  const eersteBank = Bank.bank.rekeningen.find(b => bankKeuze.includes(b.id));
  if (!rekening.iban && eersteBank?.iban) rekening.iban = eersteBank.iban;

  await bewaarRekening(rekening);
  for (const b of Bank.bank.rekeningen) {
    if (bankKeuze.includes(b.id)) {
      if (b.appRekening !== rekening.id) await Bank.koppelAanRekening(b.id, rekening.id);
    } else if (b.appRekening === rekening.id) {
      await Bank.koppelAanRekening(b.id, "");
    }
  }
  melding(nieuw ? "Rekening toegevoegd." : "Opgeslagen.", "goed");
  meld();
}
