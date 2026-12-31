/* =====================================================================
   GELDZAKEN — de bankkoppeling, kant van de app
   =====================================================================
   Praat met de dienst in ../bank/worker.js, die bij Enable Banking de
   transacties van je eigen rekening ophaalt. Wat hier staat is bewust
   dun: ondertekenen, sleutels en bankprotocollen gebeuren allemaal in
   die dienst, want die draait niet in een browser die iedereen kan
   openmaken.

   Twee dingen die hier anders zijn dan in de rest van de app:

   - De instellingen (adres en woord) en je sessie bij de bank staan in
     de store `apparaat`, en die gaat nooit mee naar de cloud. Ze horen
     bij dít apparaat. Op je telefoon vul je ze apart in.

   - Er komt niets binnen zonder dat jij het ziet. Wat opgehaald wordt
     gaat naar het nakijkscherm van het inlezen, net als een CSV. Pas
     als jij op "Toevoegen" drukt staat het in je boekhouding.
   ===================================================================== */

import { dbHaal, dbZet, dbWis, LOKAAL } from "./db.js";
import { meld, state, standaardRekening } from "./store.js";
import { spoorBij } from "./util.js";

const SLEUTEL = "bank";

/* Opslag en netwerk mogen nooit blíjven hangen. Safari in een
   geïnstalleerde app kan een IndexedDB-opdracht laten staan zonder ooit
   te antwoorden of te falen; wachten we daarop, dan doet een knop
   zichtbaar niets en weet je niet waarom. Dus zetten we overal een klok
   op. Liever een eerlijke foutmelding dan een stilte. */
const metKlok = (belofte, ms, waarover) => Promise.race([
  belofte,
  new Promise((_, mislukt) => setTimeout(() => mislukt(new Error(waarover)), ms)),
]);

export const bank = {
  geladen: false,
  adres: "",            // het adres van je eigen dienst
  woord: "",            // het afgesproken woord
  sessie: "",           // je sessie bij de bank, na het koppelen
  /* Een sessie die binnenkwam op een plek zonder adres en woord — in de
     praktijk: je bank stuurde je browser terug in plaats van de app op
     je beginscherm. Over te dragen met een code. */
  overdracht: "",
  /* Kwam die over te nemen code binnen zonder dat dít apparaat het
     koppelen begon? Dan zeggen we er een waarschuwing bij. */
  overdrachtVreemd: false,
  /* Het kenmerk van een koppeling die hier is begonnen, en tot wanneer
     we op de terugkomst wachten. Een terugkomst met een ander kenmerk
     — of zonder — wordt niet vanzelf in gebruik genomen. */
  wachtOp: null,        // { n, tot }
  /* Wat de app zelf ophaalde en jij nog niet hebt nagekeken. Dit gaat
     niet de opslag in: raak je het kwijt, dan haalt de volgende ronde
     dezelfde boekingen gewoon opnieuw op — het venster begint een week
     vóór de vorige keer en dubbel kan niet. Bewaren zou dus alleen een
     tweede waarheid opleveren die kan gaan afwijken. */
  wachtend: [],
  bankNaam: "",
  dienstVersie: "",     // welke versie je eigen dienst draait
  rekening: "",         // welke rekening je volgt
  rekeningNaam: "",
  iban: "",             // de IBAN van die rekening, zoals je bank hem geeft
  appRekening: "",
  /* De rekeningen die je volgt, elk met de rekening in je boekhouding
     waar hun boekingen heen gaan:
       [{ id, iban, naam, appRekening }]

     Dit was eerst één rekening. Wie er twee uitleest kon de tweede
     nergens kwijt, en alles belandde op dezelfde plek — stil, want
     niets in het scherm verraadde dat er een tweede bestond. De velden
     hierboven blijven staan om een bestaande koppeling over te zetten;
     zie `laad`. */
  rekeningen: [],
  vorige: [],           // gevolgd in een eerdere koppeling; zie kiesRekeningen
  kwijt: 0,             // hoeveel daarvan de app niet terugvond; zie zetOver
  geldigTot: "",        // wanneer de toestemming verloopt
  laatst: 0,            // wanneer er voor het laatst is opgehaald
  laatstVerwerkt: 0,    // wanneer je er voor het laatst echt iets mee deed
  /* Hoe vaak de app uit zichzelf mag ophalen bij het openen: uit, week
     of dag. Vaker dan eens per dag heeft geen zin — je bank staat maar
     een paar rondes per dag toe, en je afschrift verandert niet sneller
     dan je uitgeeft. */
  ritme: "uit",
  laatstGeprobeerd: 0,  // ook een mislukte poging telt, anders blijft hij hameren
  aiAan: false,         // mag een niet-herkende vraag naar Claude?
  bezig: false,
  fout: null,
  /* De uitslag van de laatste proef, zodat "het werkt" ook iets
     achterlaat. Een melding die na drie tellen verdwijnt is niet te
     onderscheiden van niets. */
  proef: null,          // { gelukt, tekst, tijd }
  /* Kon er op dit apparaat überhaupt iets bewaard worden? In de
     privémodus van sommige browsers niet, en dan is het beter dat de
     app dat zegt dan dat alles stil blijft. */
  opslag: null,         // null = nog niet geprobeerd, true/false daarna
};

/* De dienst in bank/worker.js hoort minstens zo nieuw te zijn als dit.
   Hij wordt met de hand neergezet en kan dus achterlopen op de app; dan
   mist hij reparaties die hier allang zijn gedaan en zoek je een fout op
   de verkeerde plek. Ophogen zodra de app iets nodig heeft dat alleen in
   een nieuwere dienst zit. */
export const DIENST_NODIG = 35;

const versieNummer = v => {
  const m = /^v(\d+)$/.exec(String(v || "").trim());
  return m ? Number(m[1]) : null;
};

/* Alleen waar als we het zéker weten. Een dienst die zijn versie niet
   noemt is oud, maar dat zeggen we pas als hij het zelf vertelt — en
   anders laat de verbindingstest het vanzelf zien. */
export const dienstVerouderd = () => {
  const n = versieNummer(bank.dienstVersie);
  return n !== null && n < DIENST_NODIG;
};

/* Draait dit de app vanaf je beginscherm, of gewoon een browser? Die
   twee delen op iOS hun opslag niet, en dat verschil bepaalt of een
   koppeling op de goede plek terechtkomt. */
export const opBeginscherm = () =>
  (window.matchMedia?.("(display-mode: standalone)")?.matches ?? false) || navigator.standalone === true;

export const ingesteld = () => !!(bank.adres && bank.woord);

function gelijkeTekst(a, b) {
  a = String(a); b = String(b);
  let verschil = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) verschil |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return verschil === 0;
}

/* ---------------------------------------------------------------
   Het afgesproken woord
   ---------------------------------------------------------------
   Het enige dat tussen een vreemde en je bankgegevens staat. De dienst
   draait op een openbaar adres en dat adres is niet geheim: het volgt
   een vast patroon. Wie het woord raadt, leest je rekeningen mee. Een
   woord dat je kunt onthouden is daarom te kort; het hoeft ook niet
   onthouden te worden, het staat al hier en in je dienst.
   --------------------------------------------------------------- */
export const WOORD_MINIMAAL = 24;

export function woordZwak(woord = bank.woord) {
  const w = String(woord || "").trim();
  if (!w) return false;
  if (w.length < WOORD_MINIMAAL) return true;
  /* Lang, maar steeds hetzelfde teken of een simpel rijtje. */
  return new Set(w).size < 10;
}

export function maakWoord() {
  const tekens = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const uit = [];
  /* Alleen bytes die eerlijk over de tekens verdelen, zonder voorkeur. */
  const grens = 256 - (256 % tekens.length);
  while (uit.length < 32) {
    for (const b of crypto.getRandomValues(new Uint8Array(48))) {
      if (b < grens && uit.length < 32) uit.push(tekens[b % tekens.length]);
    }
  }
  return uit.join("");
}

/* Een binnengekomen code hier in gebruik nemen, op jouw uitdrukkelijke
   verzoek. */
export async function gebruikHier() {
  const code = bank.overdracht;
  if (!code) return false;
  await neemOver(code);
  bank.overdracht = "";
  bank.overdrachtVreemd = false;
  await bewaar();
  return true;
}

/* ---------------------------------------------------------------
   Zelf ophalen
   ---------------------------------------------------------------
   Een app in een browser draait niet op de achtergrond, dus "zelf
   ophalen" betekent hier: bij het openen, als het lang genoeg geleden
   is. Verder dan eens per dag gaan we niet — je bank staat maar een
   paar rondes toe, en je afschrift verandert niet sneller dan je
   uitgeeft.
   --------------------------------------------------------------- */
export const RITMES = {
  uit:  { label: "Nooit",          tussen: 0,            uitleg: "Je haalt zelf op wanneer je wil." },
  week: { label: "Eens per week",  tussen: 7 * 86400_000, uitleg: "Bij het openen, als het een week geleden is." },
  dag:  { label: "Eens per dag",   tussen: 86400_000,     uitleg: "Bij het openen, als het een dag geleden is. Vaker mag je bank niet." },
};

/* Niet blijven hameren als het misgaat: na een mislukte poging wachten
   we een paar uur, ook bij "eens per dag". */
const RUST_NA_POGING = 4 * 3600_000;

export async function haalZelfOp() {
  const ritme = RITMES[bank.ritme];
  if (!ritme?.tussen) return null;
  if (!gekoppeld() || !bank.rekeningen.length) return null;
  if (bank.wachtend.length) return null;          // er ligt al iets te wachten
  if (Date.now() - (bank.laatst || 0) < ritme.tussen) return null;
  if (Date.now() - (bank.laatstGeprobeerd || 0) < RUST_NA_POGING) return null;

  bank.laatstGeprobeerd = Date.now();
  await bewaar();
  spoorBij(`zelf ophalen (${bank.ritme})`);

  try {
    /* Een week terug vanaf de vorige keer, net als wanneer je zelf op
       de knop drukt: banken boeken wel eens met vertraging. */
    const vanaf = bank.laatst
      ? new Date(bank.laatst - 7 * 86400_000).toISOString().slice(0, 10)
      : null;
    const uit = await haalTransacties({ vanaf, alles: !bank.laatst });
    bank.wachtend = uit.transacties || [];
    spoorBij(`zelf opgehaald: ${bank.wachtend.length}`);
    return bank.wachtend.length;
  } catch (e) {
    /* Niet schreeuwen: je vroeg hier niet om en je bent met iets anders
       bezig. Het staat in het spoor, en de volgende ronde probeert het
       opnieuw. */
    spoorBij(`zelf ophalen lukte niet: ${e.message}`);
    return null;
  }
}

/* Je hebt de boekingen nagekeken en toegevoegd. Daarmee is wat
   klaarstond afgehandeld, en begint het tellen opnieuw. */
export async function zetVerwerkt() {
  bank.laatstVerwerkt = Date.now();
  bank.wachtend = [];
  await bewaar();
}

/* Hoe lang is het geleden dat je er echt iets mee deed? */
export const dagenStil = () => {
  const sinds = bank.laatstVerwerkt || bank.laatst;
  if (!sinds) return null;
  return Math.floor((Date.now() - sinds) / 86400_000);
};

/* Het signaal voor je startscherm, of niets als er niets te melden is. */
export function signaal() {
  if (!gekoppeld()) return null;

  if (bank.wachtend.length) {
    const n = bank.wachtend.length;
    return {
      soort: "goed", icoon: "📥", route: "#/importeren",
      titel: `${n} ${n === 1 ? "boeking staat" : "boekingen staan"} klaar`,
      tekst: "Opgehaald bij je bank en nog niet nagekeken. Tik om ze in te delen.",
    };
  }

  const dagen = dagenStil();
  if (dagen !== null && dagen >= 7) {
    return {
      soort: "let-op", icoon: "🏦", route: "#/importeren",
      titel: `Al ${dagen} dagen geen boekingen opgehaald`,
      tekst: "Hoe langer je wacht, hoe meer er in één keer na te kijken is. Tik om nu op te halen.",
    };
  }
  return null;
}
export const gekoppeld = () => ingesteld() && !!bank.sessie;

/* Hoeveel dagen is de toestemming nog geldig? Null als we het niet
   weten. Onder de twee weken gaan we erover beginnen. */
export function dagenGeldig() {
  if (!bank.geldigTot) return null;
  const tot = Date.parse(bank.geldigTot);
  if (!isFinite(tot)) return null;
  return Math.ceil((tot - Date.now()) / 86400_000);
}

/* ---------------------------------------------------------------
   Bewaren op dit apparaat
   --------------------------------------------------------------- */
export async function laad() {
  if (bank.geladen) return bank;
  try {
    const bewaard = await metKlok(dbHaal(LOKAAL, SLEUTEL), 3000, "opslag antwoordt niet");
    if (bewaard) Object.assign(bank, bewaard, { bezig: false, fout: null });
    bank.wachtend = [];   // staat nooit in de opslag; zie `bewaar`

    /* Eén gekozen rekening uit een oudere versie wordt er hier één in
       de lijst. Zonder dit zou je koppeling bij het bijwerken stil
       verdwijnen. */
    if (!Array.isArray(bank.rekeningen)) bank.rekeningen = [];
    if (!bank.rekeningen.length && bank.rekening) {
      bank.rekeningen = [{
        id: bank.rekening,
        iban: bank.iban || "",
        naam: bank.rekeningNaam || "",
        appRekening: bank.appRekening || "",
      }];
    }
    bank.opslag = true;
  } catch {
    /* Geen opslag — bijvoorbeeld een database die nog op de oude versie
       staat omdat de app ergens anders nog openstaat. Alles werkt dan
       nog wel, maar alleen tot je de app sluit. */
    bank.opslag = false;
  }
  bank.geladen = true;
  return bank;
}

async function bewaar() {
  /* `wachtend` blijft hier bewust buiten: dat is wat er deze keer is
     opgehaald en nog niet nagekeken, en dat halen we desnoods opnieuw
     op. Bewaren zou een tweede waarheid maken die kan gaan afwijken. */
  const { geladen, bezig, fout, opslag, wachtend, ...rest } = bank;
  const voor = bank.opslag;
  try { await metKlok(dbZet(LOKAAL, { id: SLEUTEL, ...rest }), 3000, "opslag antwoordt niet"); bank.opslag = true; }
  catch { bank.opslag = false; spoorBij("bewaren lukte niet (opslag antwoordt niet)"); }
  /* Slaat het om, dan hoort het scherm dat te laten zien. Het antwoord
     komt vaak pas als de knop zijn werk al heeft gedaan. */
  if (voor !== bank.opslag) meld();
}

export async function zetInstellingen({ adres, woord, aiAan, overdracht, ritme }) {
  const voor = bank.adres + "|" + bank.woord;
  if (adres !== undefined) bank.adres = String(adres).trim().replace(/\/+$/, "");
  if (woord !== undefined) bank.woord = String(woord).trim();
  if (aiAan !== undefined) bank.aiAan = !!aiAan;
  if (overdracht !== undefined) bank.overdracht = String(overdracht).trim();
  if (ritme !== undefined && RITMES[ritme]) bank.ritme = ritme;
  bank.fout = null;
  /* Verander je adres of woord, dan zegt een oude uitslag niets meer. */
  if (voor !== bank.adres + "|" + bank.woord) bank.proef = null;
  await bewaar();
}

/* Alles weg: de koppeling, het woord, het adres. */
export async function vergeetAlles() {
  /* Eerst de toestemming bij de bank intrekken, zolang we het adres en
     het woord nog hebben. Anders bleef de sessie daar tot een half jaar
     geldig, ook al weet dit apparaat hem niet meer. Lukt het niet, dan
     vergeten we toch — het blijft ook zonder sleutel van de dienst
     onbruikbaar. */
  if (bank.sessie && ingesteld()) {
    try { await roep("/loskoppelen", { methode: "POST", lijf: { sessie: bank.sessie } }); }
    catch { /* niet erg */ }
  }
  Object.assign(bank, {
    adres: "", woord: "", sessie: "", overdracht: "", overdrachtVreemd: false, wachtOp: null,
    bankNaam: "", rekening: "", rekeningNaam: "", iban: "", appRekening: "", rekeningen: [],
    vorige: [], kwijt: 0,
    wachtend: [], geldigTot: "", laatst: 0, laatstVerwerkt: 0, laatstGeprobeerd: 0,
    aiAan: false, fout: null, proef: null,
  });
  try { await dbWis(LOKAAL, SLEUTEL); } catch { /* niets aan te doen */ }
}

/* ---------------------------------------------------------------
   Praten met de dienst
   --------------------------------------------------------------- */
async function roep(pad, { methode = "GET", lijf = null } = {}) {
  if (!ingesteld()) {
    spoorBij(`geen adres of woord bekend (adres ${bank.adres ? "ja" : "nee"}, woord ${bank.woord ? "ja" : "nee"})`);
    throw new Error("Vul eerst het adres en het woord van je bankdienst in.");
  }
  spoorBij(`verzoek ${methode} ${pad}`);

  let antwoord;
  /* Een verzoek dat nooit antwoordt laat de knop eeuwig op "Bezig…"
     staan. Twintig seconden is ruim; daarna weet je genoeg. */
  const afbreken = new AbortController();
  const klok = setTimeout(() => afbreken.abort(), 20000);
  try {
    antwoord = await fetch(bank.adres + pad, {
      method: methode,
      signal: afbreken.signal,
      headers: {
        Authorization: `Bearer ${bank.woord}`,
        ...(lijf ? { "Content-Type": "application/json" } : {}),
      },
      body: lijf ? JSON.stringify(lijf) : undefined,
    });
  } catch (fout) {
    /* De browser vertelt niet óf het adres onbereikbaar was óf dat het
       antwoord om een andere reden niet doorkwam. In de praktijk is dat
       tweede bijna altijd HERKOMST: staat dit adres daar niet bij, dan
       laat de browser het antwoord niet door en ziet het er hetzelfde
       uit als een verkeerd adres. Dus noemen we ze allebei. */
    spoorBij(fout?.name === "AbortError"
      ? "na 20 seconden nog geen antwoord"
      : `verzoek kwam niet aan: ${fout?.message || fout?.name || "onbekend"}`);
    /* Drie oorzaken geven hier precies hetzelfde beeld, en de browser
       zegt niet welke het is. Ze alle drie noemen is eerlijker dan er
       één uitlichten — en open je het adres zelf, dan zie je het meteen. */
    const stil = new Error(
      "De dienst antwoordde niet. Dat kan drie dingen betekenen: het adres klopt niet, "
      + "de dienst draait niet (opnieuw neergezet?), of "
      + `${location.origin} staat niet in HERKOMST. Open het adres hierboven in je browser — `
      + "dan zie je welke van de drie het is.");
    stil.geenAntwoord = true;   // er kwam écht niets terug, zie proefVerbinding
    throw stil;
  } finally {
    clearTimeout(klok);
  }
  spoorBij(`antwoord ${antwoord.status}`);

  /* Hij antwoordt. Een eerdere klacht dat dat niet zo was is daarmee
     niet meer waar, en een melding die niet meer waar is hoort weg —
     anders staat er straks iets roods onder iets groens. */
  if (antwoord.ok) bank.fout = null;

  let gegevens = null;
  try { gegevens = await antwoord.json(); } catch { /* geen JSON */ }

  if (!antwoord.ok) {
    if (antwoord.status === 401) {
      throw new Error("Het woord klopt niet met dat van de dienst. "
        + "Kijk of GELDZAKEN_WOORD in je dienst letterlijk hetzelfde is als hierboven.");
    }
    if (antwoord.status === 403) throw new Error(gegevens?.fout || "De dienst laat dit adres niet toe.");

    /* Wat er met de koppeling moet gebeuren beslist de aanroeper: die
       weet of dit over de koppeling ging of over één rekening. */
    if (gegevens?.dienst) bank.dienstVersie = gegevens.dienst;
    const e = new Error(gegevens?.fout || "De bankdienst gaf een fout terug.");
    e.opnieuw = !!gegevens?.opnieuw;
    e.oudeRekening = !!gegevens?.oudeRekening;
    throw e;
  }
  return gegevens || {};
}

/* Zegt je bank dat deze sessie niet bestaat, dan hóórt de app te
   stoppen met doen alsof je gekoppeld bent. Bleef hij dat volhouden, dan
   stond er "Gekoppeld met Rabobank" boven een knop die bij elke tik
   dezelfde klacht gaf, en was er niets dat je op het idee bracht om
   gewoon opnieuw te koppelen.

   Wélke rekeningen je volgde blijft staan. Daaraan herkennen we ze
   straks terug, zodat je niet opnieuw hoeft te kiezen. */
async function laatSessieLos() {
  spoorBij("de sessie bestaat niet meer — koppeling losgelaten");
  bank.sessie = "";
  bank.rekening = "";
  bank.rekeningNaam = "";
  bank.geldigTot = "";
  await bewaar();
  meld();
}

export async function proefVerbinding() {
  try {
    const uit = await roep("/status");
    /* De dienst zet je met de hand neer, dus hij kan achterlopen op de
       app zonder dat iets dat verraadt — en dan zoek je een fout die
       daar allang gerepareerd is. Dus vragen we het gewoon. */
    bank.dienstVersie = uit?.dienst || "";
    /* Een oude klacht hoort te verdwijnen zodra hij niet meer waar is.
       Bleef hij staan, dan las je onder een groen vinkje nog steeds dat
       de dienst niet antwoordde — twee dingen tegelijk, waarvan er één
       loog, en geen manier om te zien welke. */
    bank.fout = null;
    bank.proef = {
      gelukt: true,
      /* De kop zegt al dat de dienst antwoordt; dat hoeft er niet
         nóg een keer onder te staan. */
      tekst: uit?.dienst ? `Hij draait ${uit.dienst}.` : "",
      tijd: Date.now(),
    };
    await bewaar();
    return true;
  } catch (fout) {
    /* Of de dienst zweeg dan wel antwoordde met een weigering is een
       wezenlijk verschil: het eerste wijst op het adres of HERKOMST, het
       tweede betekent dat je hem gewoon hebt bereikt. */
    bank.proef = { gelukt: false, tekst: fout.message, geenAntwoord: !!fout.geenAntwoord, tijd: Date.now() };
    await bewaar();
    throw fout;
  }
}

export async function welkeBanken(land = "NL") {
  const uit = await roep(`/banken?land=${encodeURIComponent(land)}`);
  return uit.banken || [];
}

/* ---------------------------------------------------------------
   Koppelen
   ---------------------------------------------------------------
   Je gaat naar je bank, logt daar in, en komt terug op dit adres met
   het sessienummer in het anker. Dat anker sturen browsers nooit naar
   een server, dus het nummer komt alleen hier terecht.
   --------------------------------------------------------------- */
/* Een willekeurig kenmerk, lang genoeg om niet te raden. */
function nieuwKenmerk() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/* Hoe lang we op de terugkomst van een hier begonnen koppeling wachten. */
const WACHT_OP_BANK = 30 * 60_000;

export async function koppelStarten(bankNaam, land = "NL") {
  const terug = location.origin + location.pathname;
  const nonce = nieuwKenmerk();
  const uit = await roep("/koppel", { methode: "POST", lijf: { bank: bankNaam, land, terug, nonce } });
  if (!uit.url) throw new Error("De dienst gaf geen inlogadres terug.");

  /* De naam alvast onthouden; na de terugkomst weten we anders niet
     meer bij welke bank je was. En het kenmerk: daaraan herkennen we
     straks dat de terugkomst bij deze koppeling hoort. */
  bank.bankNaam = bankNaam;
  bank.wachtOp = { n: nonce, tot: Date.now() + WACHT_OP_BANK };
  await bewaar();

  location.href = uit.url;
  return uit;
}

/* Wordt bij het opstarten aangeroepen, vóór de router. Staat er een
   sessie in het anker, dan slaan we die op en halen we het anker weg —
   anders blijft hij in je adresbalk en in je geschiedenis staan. */
export async function verwerkTerugkomst() {
  const anker = location.hash || "";

  /* De nieuwe weg: de dienst geeft de code van je bank door en wij
     wisselen hem in. Dat gebeurt hier en niet bij de dienst, omdat het
     maar één keer mag en een adres meer dan eens kan worden opgehaald. */
  if (anker.startsWith("#bankcode=")) {
    const delen = new URLSearchParams(anker.slice(1));
    const code = delen.get("bankcode") || "";
    const kenmerk = delen.get("n") || "";
    history.replaceState(null, "", location.pathname + location.search + "#/instellingen");
    await laad();

    if (!/^[\w-]{1,512}$/.test(code)) {
      bank.fout = "De terugkomst van je bank was onleesbaar. Begin opnieuw.";
      return "mislukt";
    }

    /* Hoort deze terugkomst bij een koppeling die hier begon? Alleen
       dan nemen we hem vanzelf in gebruik.

       Zonder deze controle kon iedereen je een link sturen naar de app
       met een code van zijn éígen bank erin. Opende je die, dan stond
       zijn rekening ineens in jouw app — en de jouwe was weg. Je zou er
       zijn boekingen in kunnen overnemen zonder het te merken. */
    const wacht = bank.wachtOp;
    const eigen = !!(wacht && kenmerk && gelijkeTekst(wacht.n, kenmerk) && Date.now() < wacht.tot);
    bank.wachtOp = null;

    if (!ingesteld() || !eigen) {
      /* Geland waar het adres en het woord niet staan — meestal Safari,
         terwijl de app op je beginscherm ze wel heeft — of hier zonder
         dat het hier begon. Niets vanzelf: je ziet de code, en kiest zelf
         waar hij heen gaat. Haast is geboden: zo'n code van je bank is
         maar kort geldig. */
      bank.overdracht = "c:" + code;
      bank.overdrachtVreemd = ingesteld();
      bank.fout = null;
      spoorBij(ingesteld()
        ? "code binnengekomen voor een koppeling die hier niet begon — niet vanzelf gebruikt"
        : "code binnengekomen zonder adres en woord — over te dragen");
      await bewaar();
      return "overdracht";
    }

    try {
      await wisselCodeIn(code);
      return "gekoppeld";
    } catch (e) {
      bank.fout = e.message;
      bank.proef = { gelukt: false, tekst: e.message, geenAntwoord: false, koppelen: true, tijd: Date.now() };
      await bewaar();
      return "mislukt";
    }
  }

  if (!anker.startsWith("#bank=")) return null;

  const waarde = decodeURIComponent(anker.slice(6));
  history.replaceState(null, "", location.pathname + location.search + "#/instellingen");

  await laad();

  if (waarde === "afgebroken") { bank.fout = "Het koppelen is bij de bank afgebroken."; return "afgebroken"; }
  if (waarde === "mislukt" || !waarde) { bank.fout = "De bank gaf geen sessie terug."; return "mislukt"; }

  /* Ging het onderweg mis, dan komt de reden mee terug. Zonder dat zou
     je op een kale pagina van de dienst zijn blijven staan, zonder weg
     terug en zonder te weten waarom — net nadat je het hele inloggen
     bij je bank hebt doorlopen. */
  if (waarde.startsWith("fout:")) {
    bank.fout = waarde.slice(5) || "Het koppelen lukte niet.";
    bank.proef = { gelukt: false, tekst: bank.fout, geenAntwoord: false, koppelen: true, tijd: Date.now() };
    spoorBij(`terug van de bank met een fout: ${bank.fout}`);
    await bewaar();
    return "mislukt";
  }

  /* Hier komt bijna iedereen met een iPhone terecht.

     Je begint het koppelen in de app op je beginscherm, maar je bank
     stuurt je browser terug — en op iOS is dat Safari, met een eigen
     opslag die niets weet van wat er in die app staat. De sessie landt
     dus op de ene plek en het adres en het woord op de andere, en dan
     gaat er niets meer.

     Weggooien zou zonde zijn: het inloggen met je kaartlezer is gelukt
     en deze sessie is geldig. Dus bewaren we hem als iets om over te
     dragen, en laat het scherm zien hoe. */
  /* Een kant-en-klare sessie in het anker kwam alleen van een oude
     dienst. Die nemen we nooit meer vanzelf over: zo'n link kan net zo
     goed van iemand anders komen, met zijn eigen bank erin. Je ziet hem
     als code, en kiest zelf. */
  if (!/^[\w-]{1,200}$/.test(waarde)) {
    bank.fout = "De terugkomst van je bank was onleesbaar. Begin opnieuw.";
    return "mislukt";
  }
  bank.overdracht = "s:" + waarde;
  bank.overdrachtVreemd = ingesteld();
  bank.fout = null;
  spoorBij("sessie in het anker — niet vanzelf gebruikt");
  await bewaar();
  return "overdracht";
}

/* Een sessie in gebruik nemen: bewaren, en meteen kijken welke
   rekeningen eraan hangen. Hoort er maar één bij, dan kiezen we die
   vast. Dit loopt langs twee kanten binnen — recht van de bank terug,
   en overgenomen uit een andere browser — dus staat het hier apart. */
async function zetSessie(sessie, meegekregen = null) {
  bank.sessie = sessie;
  bank.overdracht = "";
  bank.overdrachtVreemd = false;
  bank.fout = null;
  await bewaar();

  try {
    /* Sinds v35 geeft de dienst de rekeningen meteen bij het inwisselen;
       daar staan de IBAN's in. Een oudere dienst vragen we ernaar. */
    const { rekeningen, bank: naam, geldigTot } =
      meegekregen?.rekeningen?.length ? meegekregen : await haalRekeningen();
    if (naam) bank.bankNaam = naam;
    if (geldigTot) bank.geldigTot = geldigTot;
    if (rekeningen.length === 1) {
      /* Is er maar één, dan hoef je niets te kiezen. */
      await kiesRekeningen([rekeningen[0]]);
    } else {
      await zetOver(rekeningen);
    }
    await bewaar();
  } catch (e) {
    bank.fout = e.message;
  }
}

/* De code van je bank inwisselen voor een sessie. De dienst doet de
   aanroep; wij doen hem precies één keer. */
async function wisselCodeIn(code) {
  const uit = await roep("/sessie", { methode: "POST", lijf: { code } });
  if (!uit?.sessie) throw new Error("De dienst gaf geen sessie terug.");
  await zetSessie(uit.sessie, uit);
  if (bank.fout) throw new Error(bank.fout);
}

/* Wat je in je browser kreeg hier in gebruik nemen.

   Er zijn twee soorten: een sessie die al is ingewisseld, en een code
   van je bank die dat nog moet. Ze zien er hetzelfde uit, dus zetten we
   er bij het overdragen een letter voor. Zonder die letter gaan we uit
   van een sessie — dat is wat een oudere dienst teruggaf. */
export async function neemOver(waarde) {
  let schoon = String(waarde || "").trim();
  let isCode = false;
  if (/^[cs]:/.test(schoon)) {
    isCode = schoon[0] === "c";
    schoon = schoon.slice(2);
  }
  if (!/^[\w-]{1,200}$/.test(schoon)) {
    throw new Error("Dat lijkt geen geldige code. Neem hem helemaal over, zonder spaties.");
  }
  if (!ingesteld()) {
    throw new Error("Vul eerst het adres en het woord van je bankdienst in.");
  }

  if (isCode) {
    spoorBij("code overgenomen uit een andere browser");
    await wisselCodeIn(schoon);
    return true;
  }

  spoorBij("sessie overgenomen uit een andere browser");
  await zetSessie(schoon);
  if (!bank.fout) return true;

  /* Zonder voorvoegsel weten we niet wát je plakte, en een sessie en een
     code zien er hetzelfde uit. Zegt je bank dat deze sessie niet
     bestaat, dan was het waarschijnlijk een code — die wisselen we dan
     alsnog in. Dit kan geen kwaad: bestond de sessie wel, dan komen we
     hier niet. */
  if (!bank.sessie) {
    spoorBij("geen sessie — dan was het misschien een code");
    try {
      await wisselCodeIn(schoon);
      return true;
    } catch (tweede) {
      throw new Error(`${bank.fout} En als code inwisselen lukte ook niet: ${tweede.message}`);
    }
  }
  throw new Error(bank.fout);
}

export async function haalRekeningen() {
  let uit;
  try {
    uit = await roep("/rekeningen", { methode: "POST", lijf: { sessie: bank.sessie } });
  } catch (e) {
    /* Dit ging over de koppeling zelf, dus hier is het echt voorbij. */
    if (e.opnieuw) await laatSessieLos();
    throw e;
  }
  return { rekeningen: uit.rekeningen || [], bank: uit.bank || "", geldigTot: uit.geldigTot || "" };
}

/* Een IBAN zonder spaties en in hoofdletters: zo staat hij nooit twee
   keer net anders in de weg. */
const kaalIban = s => String(s || "").replace(/\s+/g, "").toUpperCase();

export const rekeningMetIban = iban => {
  const kaal = kaalIban(iban);
  if (kaal.length < 8) return null;
  return state.rekeningen.find(r => kaalIban(r.iban) === kaal) || null;
};

/* Welke rekening die je al volgde is dit?

   Een rekening krijgt bij elke koppeling een ander nummer. Zochten we
   alleen daarop, dan was na opnieuw koppelen elke rekening onbekend. Dus
   daarna op het kenmerk, dat wél gelijk blijft, en dan op de IBAN — die
   van je bank, of die je zelf invulde bij de rekening waar hij hoort. */
function vondVoor(r, oude) {
  const iban = kaalIban(r.iban);
  const eigen = o => kaalIban(state.rekeningen.find(a => a.id === o.appRekening)?.iban);
  return oude.find(o => o.id === r.id)
    || (r.kenmerk && oude.find(o => o.kenmerk === r.kenmerk))
    || (iban && oude.find(o => kaalIban(o.iban) === iban))
    || (iban && oude.find(o => !o.iban && eigen(o) === iban))
    || null;
}

/* Wat je volgde overzetten op de nummers van deze koppeling. Rekeningen
   die er niet meer in zitten vallen af: vragen naar een oud nummer levert
   alleen "verlopen" op, over een koppeling die allang voorbij is.
   Geeft terug of er iets veranderde. */
async function zetOver(lijst) {
  const oude = bank.rekeningen;
  if (!oude.length || !lijst.length) return false;
  if (oude.every(o => lijst.some(r => r.id === o.id))) return false;
  const terug = lijst.filter(r => vondVoor(r, oude));
  spoorBij(`nieuwe rekeningnummers: ${terug.length} van ${oude.length} teruggevonden`);
  await kiesRekeningen(terug);
  /* Stil één rekening minder volgen is erger dan een vraag stellen. */
  bank.kwijt = Math.max(0, oude.length - terug.length);
  await bewaar();
  return true;
}

/* Iets doen met de rekeningen die je volgt, en bij "verlopen" eerst
   nagaan wát er verlopen is.

   Dat kan over de koppeling gaan, maar net zo goed over het nummer van
   een rekening uit een vorige koppeling. Hier ging het mis: de app nam
   het eerste aan en gooide een koppeling weg die net gemaakt was. Nu
   vragen we de koppeling zelf op. Leeft die, dan zetten we de nummers
   recht en proberen het nog één keer. */
async function metVerseNummers(werk) {
  try {
    return await werk();
  } catch (e) {
    if (!e.opnieuw && !e.oudeRekening) throw e;
    spoorBij("geweigerd — nakijken of het aan de koppeling ligt of aan het rekeningnummer");
    const { rekeningen } = await haalRekeningen();   // is de koppeling weg, dan laat deze hem los
    if (await zetOver(rekeningen)) return werk();
    /* De koppeling leeft en de nummers kloppen, en toch "verlopen". Een
       dienst van vóór v35 zegt dat bij elke weigering; dan weten we het
       niet en gooien we niets weg. */
    if (e.opnieuw && !dienstVerouderd()) await laatSessieLos();
    throw e;
  }
}

/* Welke rekeningen volg je? Wat je al had gekoppeld blijft staan; wat
   er nieuw bij komt zoeken we op IBAN op in je boekhouding. */
export async function kiesRekeningen(lijst) {
  const oude = [...bank.rekeningen, ...(bank.vorige || [])];
  const gebruikt = new Set();
  bank.rekeningen = lijst.map(r => {
    const bestond = vondVoor(r, oude);
    if (bestond) gebruikt.add(bestond);
    const iban = r.iban || bestond?.iban || "";
    return {
      id: r.id,
      iban,
      kenmerk: r.kenmerk || bestond?.kenmerk || "",
      naam: r.naam || bestond?.naam || "",
      soort: r.soort || bestond?.soort || "",
      saldo: bestond?.saldo || null,
      appRekening: bestond?.appRekening || rekeningMetIban(iban)?.id || "",
    };
  });

  /* Wat we niet terugvonden bewaren we nog even. Noemt je bank de IBAN
     pas later, dan weten we alsnog waar die rekening bij jou hoort. */
  bank.vorige = oude.filter(o => !gebruikt.has(o)).slice(0, 12);
  bank.kwijt = 0;

  /* De oude velden meenemen, zodat een scherm dat ze nog leest niets
     geks laat zien. */
  const eerste = bank.rekeningen[0];
  bank.rekening = eerste?.id || "";
  bank.rekeningNaam = eerste?.iban || eerste?.naam || "";
  bank.iban = eerste?.iban || "";
  bank.appRekening = eerste?.appRekening || "";

  await bewaar();
  meld();
}

/* Waar horen de boekingen van déze bankrekening heen? Eerst wat je
   koos, dan de IBAN, en anders je standaardrekening. */
export function boekOpRekening(bankRekeningId = null) {
  const r = bankRekeningId
    ? bank.rekeningen.find(x => x.id === bankRekeningId)
    : bank.rekeningen[0];
  if (!r) return standaardRekening() || null;
  return state.rekeningen.find(a => a.id === r.appRekening)
    || rekeningMetIban(r.iban)
    || standaardRekening()
    || null;
}

/* Eén bankrekening aan een rekening in je boekhouding hangen.

   Hier wordt met opzet niet hertekend. Je bent op dat moment net een
   keuzelijst aan het bedienen, en het scherm onder je handen vervangen
   maakt van een gemaakte keuze een keuze die lijkt te zijn
   teruggesprongen. Wat je koos staat er al; alleen de uitleg eronder
   loopt een moment achter. */
export async function koppelAanRekening(bankRekeningId, appRekeningId) {
  const r = bank.rekeningen.find(x => x.id === bankRekeningId);
  if (!r) return;
  r.appRekening = appRekeningId || "";
  if (bank.rekeningen[0] === r) bank.appRekening = r.appRekening;
  await bewaar();
}

export async function loskoppelen() {
  if (bank.sessie) {
    /* Lukt het intrekken niet, dan vergeten we hem hier toch — de
       toestemming verloopt vanzelf. */
    try { await roep("/loskoppelen", { methode: "POST", lijf: { sessie: bank.sessie } }); }
    catch { /* niet erg */ }
  }
  Object.assign(bank, { sessie: "", rekening: "", rekeningNaam: "", geldigTot: "", laatst: 0 });
  await bewaar();
}

/* ---------------------------------------------------------------
   Wat er volgens je bank op staat
   ---------------------------------------------------------------
   Per gevolgde rekening de stand die de bank noemt, met de dag waarop
   die gold. Daarmee laat het rekeningenscherm zien of de app nog klopt.

   Een dienst van vóór v33 kent dit niet; dan staat er gewoon niets en
   werkt al het andere als vanouds. Mislukt het, dan houden we de vorige
   stand: die is nog steeds wat de bank toen zei.
   --------------------------------------------------------------- */
export async function haalSaldi() {
  if (!gekoppeld() || !bank.rekeningen.length) return 0;
  return metVerseNummers(vraagSaldi);
}

async function vraagSaldi() {
  let gelukt = 0;
  for (const r of bank.rekeningen) {
    try {
      const uit = await roep("/saldo", { methode: "POST", lijf: { sessie: bank.sessie, rekening: r.id } });
      if (typeof uit.saldo === "number" && isFinite(uit.saldo)) {
        r.saldo = { bedrag: uit.saldo, datum: uit.datum || null, opgehaald: Date.now() };
        gelukt++;
      }
    } catch (fout) {
      spoorBij(`saldo ophalen lukte niet: ${fout.message}`);
      if (fout.opnieuw || fout.oudeRekening) throw fout;
      /* Een oude dienst: de volgende rekening gaat net zo. */
      if (/onbekend pad/i.test(fout.message)) break;
    }
  }
  if (gelukt) { await bewaar(); meld(); }
  return gelukt;
}

/* De stand van de bank voor een rekening in je boekhouding: de som van
   de bankrekeningen die erop uitkomen. Null als we het niet weten. */
export function bankSaldoVan(appRekeningId) {
  const erop = bank.rekeningen.filter(r => r.appRekening === appRekeningId);
  if (!erop.length || erop.some(r => !r.saldo)) return null;
  return {
    bedrag: Math.round(erop.reduce((s, r) => s + r.saldo.bedrag, 0) * 100) / 100,
    datum: erop.map(r => r.saldo.datum).filter(Boolean).sort()[0] || null,
    opgehaald: Math.min(...erop.map(r => r.saldo.opgehaald || 0)),
  };
}

/* ---------------------------------------------------------------
   Ophalen
   --------------------------------------------------------------- */
export async function haalTransacties({ vanaf = null, alles = false } = {}) {
  if (!gekoppeld()) throw new Error("Er is nog geen bankrekening gekoppeld.");

  bank.bezig = true;
  bank.fout = null;
  try {
    const uitslag = await metVerseNummers(vraagTransacties);

    bank.laatst = Date.now();
    await bewaar();
    /* Meteen de standen erbij: dan zie je na het nakijken of het klopt.
       Lukt dat niet, dan zijn de boekingen er toch. */
    haalSaldi().catch(() => {});
    return uitslag;
  } catch (e) {
    bank.fout = e.message;
    throw e;
  } finally {
    bank.bezig = false;
  }

  async function vraagTransacties() {
    if (!bank.rekeningen.length) throw new Error("Kies eerst welke rekeningen je wilt volgen.");
    const alle = [];
    let afgekapt = false;

    /* Elke rekening apart: je bank geeft ze niet samen. Ze komen hier
       wel op één hoop, maar met hun herkomst erbij — anders weet het
       nakijkscherm niet waar een boeking vandaan kwam en belandt alles
       op dezelfde rekening. */
    for (const r of bank.rekeningen) {
      spoorBij(`ophalen voor ${r.iban || r.naam || r.id}`);
      const uit = await roep("/transacties", {
        methode: "POST",
        lijf: { sessie: bank.sessie, rekening: r.id, vanaf, alles },
      });
      afgekapt = afgekapt || !!uit.afgekapt;
      for (const t of uit.transacties || []) {
        alle.push({ ...t, bron: r.id, appRekening: r.appRekening || "" });
      }
    }
    return { transacties: alle, afgekapt };
  }
}

/* ---------------------------------------------------------------
   Een vraag voorleggen aan Claude
   ---------------------------------------------------------------
   Alleen als jij dat hebt aangezet, en alleen met de samenvatting die
   vraag.js maakt: cijfers per potje, je inkomen, je doelen. Geen losse
   boekingen, geen namen van winkels, geen rekeningnummers. Wat er
   precies overheen gaat kun je nalezen in `samenvatting()`.
   --------------------------------------------------------------- */
export async function vraagAanAI(vraag, eerder = []) {
  if (!bank.aiAan) throw new Error("Claude staat uit.");
  const { samenvatting } = await import("./vraag.js");

  const uit = await roep("/vraag", {
    methode: "POST",
    lijf: { vraag, eerder, samenvatting: samenvatting() },
  });
  if (!uit.antwoord) throw new Error("Er kwam geen antwoord terug.");
  return uit.antwoord;
}
