/* =====================================================================
   GELDZAKEN — de gegevens
   =====================================================================
   Alles wat de app weet staat in `state`, en alle wijzigingen gaan hier
   doorheen. Schermen lezen uit `state` en roepen deze functies aan; ze
   praten nooit rechtstreeks met de database of met Firestore.

   Volgorde bij elke wijziging: eerst het scherm, dan de lokale
   database, dan pas de cloud. Zo voelt de app nooit traag en werkt hij
   ook in de trein gewoon door.
   ===================================================================== */

import { dbAlles, dbZet, dbWis, dbZetVeel, dbWisVeel, dbLeeg,
         beschikbaar, STORES } from "./db.js";
import * as Sync from "./sync.js";
import * as Koppeling from "./koppeling.js";
import { CATEGORIEEN, TREFWOORDEN } from "./data/standaard.js";
import { maandNu, normaliseer, vandaagISO, maandVan, spoorBij, melding } from "./util.js";

export { Sync, Koppeling };

/* ---------------------------------------------------------------
   De toestand
   --------------------------------------------------------------- */
export const state = {
  geladen: false,

  transacties: [],
  terugkerend: [],
  potjes: [],
  doelen: [],
  rekeningen: [],
  categorieen: [],
  regels: [],

  instellingen: {
    id: "app",
    huisNaam: "Mijn huishouden",
    valuta: "EUR",
    thema: "auto",
    /* eenvoudig = inkomen verdelen over potjes, geen uitgaven boeken.
       volledig  = alles bijhouden, tot de laatste boodschap aan toe. */
    modus: "eenvoudig",
    privacy: false,              // bedragen verbergen
    potjesAutomatisch: true,     // maandelijks automatisch in de potjes storten
    personen: [],                // wie er meedoen, voor het verdelen van uitgaven
    /* Meelezen met de boodschappenapp: {aan, potje}. Zie koppeling.js. */
    koppeling: { aan: false, potje: "" },
    meldingenUit: [],            // welke waarschuwingen je op dit apparaat niet wilt zien
    ingericht: false,            // is de eerste keer instellen gedaan?
    bijgewerkt: 0,
  },

  /* Wat er uit een andere app binnenkomt. Leest alleen mee; het staat
     bewust niet in de database van Geldzaken zelf. */
  extern: { bonnen: [], winkels: new Map() },

  /* Wordt door de schermen gebruikt om te weten wat er te zien is. */
  maand: maandNu(),
};

const COLLECTIES = ["transacties", "terugkerend", "potjes", "doelen", "rekeningen", "categorieen", "regels"];

/* ---------------------------------------------------------------
   Abonnementen
   --------------------------------------------------------------- */
const luisteraars = new Set();

export function abonneer(fn) {
  luisteraars.add(fn);
  return () => luisteraars.delete(fn);
}

let meldGepland = false;
export function meld() {
  /* Meerdere wijzigingen vlak na elkaar leveren één hertekening op. */
  if (meldGepland) return;
  meldGepland = true;
  queueMicrotask(() => {
    meldGepland = false;
    luisteraars.forEach(fn => {
      try { fn(); }
      catch (e) {
        /* Hier verdween een fout in de console, en op een telefoon is er
           geen console. Breekt het tekenen af, dan blijft het scherm
           staan zoals het stond en lijkt elke knop stuk — zonder dat
           iets verraadt waarom. Dus zeggen we het nu. */
        spoorBij(`tekenen brak af: ${e?.message || e}`);
        melding(`Er ging iets mis bij het tekenen: ${e?.message || e}`, "fout");
      }
    });
  });
}

/* ---------------------------------------------------------------
   Hulpjes
   --------------------------------------------------------------- */
export function nieuweId() {
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
}

const nu = () => Date.now();

/* De tijd die bij een wijziging hoort. Altijd later dan wat er stond,
   ook als de klok van een huisgenoot voorloopt: wie iets aanpast dat hij
   voor zich ziet, hoort daarvan te winnen. */
const stempel = (collectie, r, vorig = r) =>
  Math.max(nu(), (vorig?.bijgewerkt || 0) + 1, Sync.grafTijd(collectie, r.id) + 1);

/* Mag ik hier iets wijzigen? Zonder huishouden altijd; erin alleen als
   de beheerder je bewerkrechten heeft gegeven. */
export const magBewerken = () => Sync.magBewerken();

/* Draait de app op hoofdlijnen of houd je alles bij? */
export const eenvoudig = () => (state.instellingen.modus || "eenvoudig") === "eenvoudig";

/* ---------------------------------------------------------------
   Opstarten
   --------------------------------------------------------------- */
let opslagWerkt = true;

export async function start() {
  opslagWerkt = await beschikbaar();

  if (opslagWerkt) {
    const delen = await Promise.all(STORES.map(s => dbAlles(s)));
    STORES.forEach((naam, i) => {
      const records = delen[i].filter(r => !r.verwijderd);
      if (naam === "instellingen") {
        const opgeslagen = records.find(r => r.id === "app");
        if (opgeslagen) state.instellingen = { ...state.instellingen, ...opgeslagen };
      } else {
        state[naam] = records;
      }
    });
  }

  if (!state.categorieen.length) await zetStandaardCategorieen();

  state.geladen = true;
  meld();

  await Sync.start({ meld, alleSleutels, haalRecord, tijdVan, heeftEigenGegevens, neemHuishoudenOver, verwerkRemote });

  stemKoppelingAf();
}

/* ---------------------------------------------------------------
   De koppeling met de boodschappenapp
   ---------------------------------------------------------------
   Aan of uit volgt de instelling, en die kan ook van een ander
   apparaat binnenkomen. Daarom stemmen we hem na elke wijziging
   opnieuw af in plaats van hem één keer te starten.
   --------------------------------------------------------------- */
export function stemKoppelingAf() {
  const aan = !!state.instellingen.koppeling?.aan;
  if (aan) {
    Koppeling.start({
      onData: () => {
        state.extern.bonnen = Koppeling.koppeling.bonnen;
        state.extern.winkels = Koppeling.koppeling.winkels;
        meld();
      },
    });
  } else if (Koppeling.koppeling.actief || Koppeling.koppeling.bonnen.length) {
    Koppeling.stop();
    state.extern.bonnen = [];
    state.extern.winkels = new Map();
    meld();
  }
}

export async function zetKoppeling(velden) {
  await zetInstelling({ koppeling: { ...(state.instellingen.koppeling || {}), ...velden } });
  stemKoppelingAf();
}

async function zetStandaardCategorieen() {
  const nieuw = CATEGORIEEN.map(c => ({ ...c, budget: c.budget ?? null, bijgewerkt: stempel("categorieen", c) }));
  state.categorieen = nieuw;
  if (opslagWerkt) await dbZetVeel("categorieen", nieuw);
  for (const c of nieuw) Sync.zetRemote("categorieen", c);
}

/* ---------------------------------------------------------------
   Delen met je huishouden
   ---------------------------------------------------------------
   sync.js weet hoe iets op slot gaat en verstuurd wordt, maar niet wat
   een potje of een boeking is. Deze functies zijn de brug ertussen.
   --------------------------------------------------------------- */

/* Wat van het huishouden is. De rest van de instellingen — donker of
   licht, bedragen verbergen, op hoofdlijnen of alles — is van de
   telefoon. Zette je hem in de trein op verbergen, dan hoort dat niet
   ook thuis op de bank te gebeuren. */
const GEDEELD = ["huisNaam", "valuta", "potjesAutomatisch", "personen", "koppeling"];
const kies = (bron, velden) =>
  Object.fromEntries(velden.filter(v => bron?.[v] !== undefined).map(v => [v, bron[v]]));

function alleSleutels() {
  const uit = ["instellingen/app"];
  for (const c of COLLECTIES) for (const r of state[c]) uit.push(c + "/" + r.id);
  return uit;
}

function haalRecord(collectie, id) {
  /* `modus` gaat mee als voorzet voor wie er nieuw bij komt. */
  if (collectie === "instellingen") return { id, ...kies(state.instellingen, [...GEDEELD, "modus"]) };
  return state[collectie]?.find(r => r.id === id) || null;
}

function tijdVan(collectie, id) {
  if (collectie === "instellingen") return state.instellingen.samenBijgewerkt || 0;
  const r = state[collectie]?.find(x => x.id === id);
  return r ? r.bijgewerkt || 0 : null;
}

const heeftEigenGegevens = () =>
  ["transacties", "terugkerend", "potjes", "doelen", "rekeningen"].some(c => state[c].length);

/* Alleen wat we kennen, en met het nummer dat op het vakje stond. */
const bruikbaar = s => s && typeof s.id === "string" && s.id
  && (COLLECTIES.includes(s.c) || (s.c === "instellingen" && s.id === "app" && s.r));

async function neemInstellingenOver(s, ookModus = false) {
  state.instellingen = {
    ...state.instellingen,
    ...kies(s.r, ookModus ? [...GEDEELD, "modus"] : GEDEELD),
    samenBijgewerkt: s.t || 0,
    ingericht: true,
  };
  if (opslagWerkt) await dbZet("instellingen", state.instellingen);
  stemKoppelingAf();
}

/* Wat een huisgenoot veranderde. sync.js heeft al gekeken of het nieuwer
   is dan wat hier staat. */
async function verwerkRemote(stukken) {
  const per = new Map();
  for (const s of stukken.filter(bruikbaar)) {
    if (s.c === "instellingen") { await neemInstellingenOver(s); continue; }
    if (!per.has(s.c)) per.set(s.c, []);
    per.get(s.c).push(s);
  }
  for (const [c, lijst] of per) {
    const alles = new Map(state[c].map(r => [r.id, r]));
    const zet = [], weg = [];
    for (const s of lijst) {
      if (s.r) { const r = { ...s.r, id: s.id, bijgewerkt: s.t || 0 }; alles.set(s.id, r); zet.push(r); }
      else { alles.delete(s.id); weg.push(s.id); }
    }
    state[c] = [...alles.values()];
    if (opslagWerkt) { await dbZetVeel(c, zet); await dbWisVeel(c, weg); }
  }
  meld();
}

/* Voor het eerst binnen in een huishouden. Bij dezelfde naam gaat het
   huishouden voor: anders zouden de standaardcategorieën van een verse
   installatie die van jullie overschrijven, want die zijn net nieuwer. */
async function neemHuishoudenOver(stukken, hoe) {
  const goed = stukken.filter(bruikbaar);
  for (const c of COLLECTIES) {
    const daar = goed.filter(s => s.c === c);
    const bekend = new Set(daar.map(s => s.id));
    const eigen = hoe === "samen" ? state[c].filter(r => !bekend.has(r.id)) : [];
    state[c] = [...daar.filter(s => s.r).map(s => ({ ...s.r, id: s.id, bijgewerkt: s.t || 0 })), ...eigen];
    if (opslagWerkt) { await dbLeeg(c); await dbZetVeel(c, state[c]); }
  }
  const inst = goed.find(s => s.c === "instellingen");
  if (inst) await neemInstellingenOver(inst, true);
  meld();
}

/* ---------------------------------------------------------------
   Schrijven
   --------------------------------------------------------------- */
async function bewaar(collectie, record) {
  const lijst = state[collectie];
  const i = lijst.findIndex(r => r.id === record.id);
  record.bijgewerkt = stempel(collectie, record, lijst[i]);
  if (i >= 0) lijst[i] = record; else lijst.push(record);

  meld();
  if (opslagWerkt) await dbZet(collectie, record);
  Sync.zetRemote(collectie, record);
  return record;
}

async function wis(collectie, id) {
  const laatste = tijdVan(collectie, id) || 0;
  state[collectie] = state[collectie].filter(r => r.id !== id);
  meld();
  if (opslagWerkt) await dbWis(collectie, id);
  Sync.wisRemote(collectie, id, laatste);
}

/* ---------------------------------------------------------------
   Instellingen
   --------------------------------------------------------------- */
/* `hertekenen: false` slaat op zonder het scherm opnieuw te tekenen.
   Dat is voor instellingen die je al ziet terwijl je ze invoert — de
   naam van je huishouden bijvoorbeeld. Zou de app daar wél voor
   hertekenen, dan wordt het veld waar je in staat vervangen door een
   nieuw exemplaar, en gaat er een tik of een letter verloren. */
export async function zetInstelling(velden, { hertekenen = true } = {}) {
  /* Een kijker mag zijn eigen scherm instellen, maar niet het huishouden. */
  if (!magBewerken()) velden = Object.fromEntries(Object.entries(velden).filter(([v]) => !GEDEELD.includes(v)));
  const samen = Object.keys(velden).some(v => GEDEELD.includes(v));
  state.instellingen = { ...state.instellingen, ...velden, bijgewerkt: nu() };
  if (samen) state.instellingen.samenBijgewerkt =
    Math.max(nu(), (state.instellingen.samenBijgewerkt || 0) + 1);
  if (hertekenen) meld();
  if (opslagWerkt) await dbZet("instellingen", state.instellingen);
  if (samen) Sync.zetRemote("instellingen", { id: "app" });
}

/* =====================================================================
   TRANSACTIES
   ===================================================================== */
export function legeTransactie(velden = {}) {
  return {
    id: nieuweId(),
    datum: vandaagISO(),
    bedrag: null,
    soort: "uitgave",        // inkomst | uitgave | sparen | opname | overboeking
    categorie: "",
    omschrijving: "",
    rekening: standaardRekening()?.id || "",
    naarRekening: "",
    potje: "",
    doel: "",
    persoon: "",
    terugkerendId: "",
    /* Het kenmerk dat de bank zelf aan deze boeking gaf, als hij
       rechtstreeks is opgehaald. Hierop herkennen we bij een volgende
       ronde dat hij er al in staat. */
    bankRef: "",
    notitie: "",
    aangemaakt: nu(),
    bijgewerkt: nu(),
    ...velden,
  };
}

export const standaardRekening = () =>
  state.rekeningen.find(r => r.standaard) ||
  state.rekeningen.find(r => r.soort === "betaal") ||
  state.rekeningen[0];

export async function bewaarTransactie(t) {
  const schoon = {
    ...t,
    bedrag: Math.abs(Number(t.bedrag) || 0),
    omschrijving: String(t.omschrijving || "").trim(),
  };
  /* Van een omschrijving die je zelf indeelt leert de app een regel, zodat
     de volgende keer de categorie al klaarstaat.

     Let op de vorm: `leerRegel` wil een object. Hier stond jarenlang de
     categorie als losse tekst, en dan leverde het uitpakken binnenin
     niets op — waardoor er bij het opslaan van een boeking nooit iets
     is geleerd, terwijl de regel hierboven het tegendeel beweerde. */
  if (schoon.omschrijving && (schoon.categorie || schoon.potje)) {
    leerRegel(schoon.omschrijving, {
      categorie: schoon.categorie || null,
      potje: schoon.potje || null,
    });
  }
  return bewaar("transacties", schoon);
}

export const wisTransactie = id => wis("transacties", id);

export async function bewaarVeelTransacties(lijst) {
  const klaar = lijst.map(t => ({
    ...legeTransactie(),
    ...t,
    bedrag: Math.abs(Number(t.bedrag) || 0),
    bijgewerkt: nu(),
  })).map(t => ({ ...t, bijgewerkt: stempel("transacties", t) }));
  state.transacties = [...state.transacties, ...klaar];
  meld();
  if (opslagWerkt) await dbZetVeel("transacties", klaar);
  for (const t of klaar) Sync.zetRemote("transacties", t);
  return klaar;
}

/* Een vaste last afvinken maakt gewoon een boeking aan die eraan hangt. */
export async function boekVasteLast(post, { datum, bedrag } = {}) {
  return bewaarTransactie(legeTransactie({
    datum: datum || vandaagISO(),
    bedrag: bedrag ?? post.bedrag,
    soort: post.soort === "inkomst" ? "inkomst" : "uitgave",
    categorie: post.categorie,
    omschrijving: post.naam,
    rekening: post.rekening || standaardRekening()?.id || "",
    persoon: post.persoon || "",
    terugkerendId: post.id,
  }));
}

/* =====================================================================
   VASTE LASTEN EN VAST INKOMEN
   ===================================================================== */
export function legePost(velden = {}) {
  return {
    id: nieuweId(),
    naam: "",
    bedrag: null,
    soort: "uitgave",
    categorie: "",
    ritme: "maand",
    dag: 1,
    startMaand: maandNu(),
    eindMaand: "",
    rekening: standaardRekening()?.id || "",
    persoon: "",
    incasso: true,
    actief: true,
    notitie: "",
    aangemaakt: nu(),
    bijgewerkt: nu(),
    ...velden,
  };
}

export const bewaarPost = p => bewaar("terugkerend", { ...p, bedrag: Math.abs(Number(p.bedrag) || 0) });
export const wisPost = id => wis("terugkerend", id);

/* =====================================================================
   POTJES
   ===================================================================== */
export function legPotje(velden = {}) {
  return {
    id: nieuweId(),
    naam: "",
    icoon: "🫙",
    kleur: "#3ddc97",
    soort: "sparen",     // vast | sparen | vrij — zie bereken.js
    maandelijks: 0,
    subpotjes: [],       // [{ id, naam, bedrag }] — waaruit het bedrag bestaat
    doelBedrag: null,
    /* Wat er bij de start al in zat. Zonder dit begint elk potje op nul
       en lopen je potjes samen altijd achter op wat er werkelijk op je
       rekening staat. Alleen van betekenis voor een spaarpotje: een
       vrij potje en een vaste last gaan per maand. */
    startBedrag: 0,
    startMaand: maandNu(),
    volgorde: state.potjes.length,
    actief: true,
    notitie: "",
    aangemaakt: nu(),
    bijgewerkt: nu(),
    ...velden,
  };
}

export const legSubpotje = (velden = {}) => ({ id: nieuweId(), naam: "", bedrag: 0, ...velden });

/* Heeft een potje subpotjes, dan is het maandbedrag de som daarvan.
   We rekenen dat hier één keer uit, bij het opslaan, zodat de rest van
   de app gewoon naar `maandelijks` kan blijven kijken en de twee nooit
   uit elkaar kunnen lopen. */
export function bewaarPotje(potje) {
  const delen = (potje.subpotjes || []).filter(d => d && (d.naam || d.bedrag));
  const p = delen.length
    ? { ...potje, subpotjes: delen, maandelijks: delen.reduce((s, d) => s + (Number(d.bedrag) || 0), 0) }
    : { ...potje, subpotjes: [] };
  return bewaar("potjes", p);
}

export const wisPotje = id => wis("potjes", id);

/* =====================================================================
   SPAARDOELEN
   ===================================================================== */
export function legDoel(velden = {}) {
  return {
    id: nieuweId(),
    naam: "",
    icoon: "🎯",
    kleur: "#5b8dff",
    doelBedrag: null,
    startBedrag: 0,
    streefDatum: "",
    rekening: state.rekeningen.find(r => r.soort === "spaar")?.id || "",
    notitie: "",
    aangemaakt: nu(),
    bijgewerkt: nu(),
    ...velden,
  };
}

export const bewaarDoel = d => bewaar("doelen", d);
export const wisDoel = id => wis("doelen", id);

/* =====================================================================
   REKENINGEN
   ===================================================================== */
export function legeRekening(velden = {}) {
  return {
    id: nieuweId(),
    naam: "",
    soort: "betaal",      // betaal | spaar | beleggen | contant | schuld
    beginsaldo: 0,
    iban: "",
    kleur: "#5b8dff",
    telMee: true,
    standaard: false,
    volgorde: state.rekeningen.length,
    aangemaakt: nu(),
    bijgewerkt: nu(),
    ...velden,
  };
}

export async function bewaarRekening(r) {
  /* Er kan er maar één de standaardrekening zijn. */
  if (r.standaard) {
    for (const ander of state.rekeningen) {
      if (ander.id !== r.id && ander.standaard) await bewaar("rekeningen", { ...ander, standaard: false });
    }
  }
  return bewaar("rekeningen", r);
}
export const wisRekening = id => wis("rekeningen", id);

/* =====================================================================
   CATEGORIEËN
   ===================================================================== */
export function legeCategorie(velden = {}) {
  return {
    id: nieuweId(),
    naam: "",
    icoon: "▫️",
    kleur: "#8b98a9",
    soort: "uitgave",
    budget: null,
    vast: false,
    aangemaakt: nu(),
    bijgewerkt: nu(),
    ...velden,
  };
}

export const bewaarCategorie = c => bewaar("categorieen", c);
export const wisCategorie = id => wis("categorieen", id);

export const categorie = id => state.categorieen.find(c => c.id === id) || null;
export const categorieNaam = id => categorie(id)?.naam || "Zonder categorie";

/* =====================================================================
   REGELS — omschrijving herkennen en indelen
   ===================================================================== */
/* `erbij` is wat er verder nog over de boeking bekend is — bij een
   bankboeking de naam van de tegenpartij. Die is vaak schoner dan de
   omschrijving, waar de bank pasnummers en plaatsnamen in kwijt wil, en
   het is ook waar we een regel op leren. Zouden we er hier niet naar
   kijken, dan kon een geleerde regel bij de volgende ronde nog steeds
   missen. */
/* Past dit trefwoord op deze tekst?

   Niet als aaneengesloten stuk, maar woord voor woord. Het trefwoord
   wordt geleerd door kleine woordjes over te slaan: van "Jan de Groot
   Tuinen" blijft "jan groot" over. Zochten we dat als één stuk tekst,
   dan kwam die regel nergens meer voor — ook niet in de boeking waar
   hij van geleerd is. Zo zoeken we elk woord apart, en dan klopt het
   weer. */
const regelPast = (trefwoord, tekst) => {
  const woorden = normaliseer(trefwoord).split(/\s+/).filter(Boolean);
  return woorden.length > 0 && woorden.every(w => tekst.includes(w));
};

export function raadCategorie(omschrijving, soort = "uitgave", erbij = "") {
  const tekst = normaliseer(`${omschrijving || ""} ${erbij || ""}`);
  if (!tekst) return "";

  /* Eerst je eigen regels: die winnen altijd van de ingebouwde lijst. */
  const eigen = state.regels
    .filter(r => r.trefwoord && r.categorie && regelPast(r.trefwoord, tekst))
    .sort((a, b) => b.trefwoord.length - a.trefwoord.length)[0];
  if (eigen && state.categorieen.some(c => c.id === eigen.categorie)) return eigen.categorie;

  for (const [catId, woorden] of TREFWOORDEN) {
    if (!state.categorieen.some(c => c.id === catId)) continue;
    const cat = categorie(catId);
    if (cat && soort && cat.soort !== soort) continue;
    if (woorden.some(w => tekst.includes(w))) return catId;
  }
  return "";
}

/* Onthoudt waar je iets onder hebt gezet, zodat het de volgende keer
   vanzelf goed staat.

   Het trefwoord is de kern van de naam: "Albert Heijn 1234 Amsterdam"
   wordt "albert heijn". Komt de boeking van de bank, geef dan de
   tegenpartij mee — die is veel schoner dan de omschrijving, waar de
   bank pasnummers en plaatsnamen in kwijt wil.

   Een regel kan een categorie bevatten, een potje, of allebei. Alleen
   wat je meegeeft wordt bijgewerkt; de rest blijft staan. */
export function leerRegel(omschrijving, { categorie = null, potje = null } = {}) {
  if (categorie == null && potje == null) return;

  const kern = normaliseer(omschrijving)
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/).filter(w => w.length > 2).slice(0, 2).join(" ");
  if (kern.length < 4) return;

  const bestaand = state.regels.find(r => normaliseer(r.trefwoord) === kern);
  const velden = {};
  if (categorie != null) velden.categorie = categorie;
  if (potje != null) velden.potje = potje;

  if (bestaand) {
    const anders = Object.entries(velden).some(([k, v]) => bestaand[k] !== v);
    if (anders) bewaar("regels", { ...bestaand, ...velden });
    return;
  }
  bewaar("regels", { id: nieuweId(), trefwoord: kern, categorie: "", potje: "", ...velden,
                     aangemaakt: nu(), bijgewerkt: nu() });
}

/* Bij welk potje hoort deze uitgave? Eerst je eigen regels, dan de naam
   van het potje zelf, dan via de categorie. */
export function raadPotje(omschrijving, categorieId = "", erbij = "") {
  const potjes = state.potjes.filter(p => p.actief !== false);
  if (!potjes.length) return "";

  const tekst = normaliseer(`${omschrijving || ""} ${erbij || ""}`);
  if (!tekst) return "";

  const eigen = state.regels
    .filter(r => r.potje && r.trefwoord && regelPast(r.trefwoord, tekst))
    .sort((a, b) => b.trefwoord.length - a.trefwoord.length)[0];
  if (eigen && potjes.some(p => p.id === eigen.potje)) return eigen.potje;

  const direct = potjes.find(p => p.naam.length > 3 && tekst.includes(normaliseer(p.naam)));
  if (direct) return direct.id;

  const cat = state.categorieen.find(c => c.id === categorieId);
  if (cat) {
    const kern = normaliseer(cat.naam).split(/[^a-z0-9]+/)[0];
    const viaCategorie = potjes.find(p => kern.length > 3 && normaliseer(p.naam).includes(kern));
    if (viaCategorie) return viaCategorie.id;
  }
  return "";
}

export const bewaarRegel = r => bewaar("regels", r);
export const wisRegel = id => wis("regels", id);

/* Alles wat nog niet is ingedeeld alsnog langs de regels halen.

   Dit raakt boekingen aan die er al staan, dus het gebeurt nooit
   vanzelf — je vraagt erom. En het vult alleen lege plekken: wat jij
   zelf hebt ingedeeld blijft staan, ook als een regel iets anders
   zou zeggen. Jouw keuze wint van een vermoeden.

   Met `alleenTellen` verandert er niets; dan hoor je alleen hoeveel er
   te winnen valt, zodat een knop kan zeggen waar hij over gaat. */
export async function pasRegelsToe({ alleenTellen = false } = {}) {
  const gewijzigd = [];

  const bijgewerkt = state.transacties.map(t => {
    if (t.soort !== "uitgave" && t.soort !== "inkomst") return t;

    const velden = {};
    if (!t.categorie) {
      const geraden = raadCategorie(t.omschrijving, t.soort);
      if (geraden) velden.categorie = geraden;
    }
    if (t.soort === "uitgave" && !t.potje) {
      const geraden = raadPotje(t.omschrijving, velden.categorie || t.categorie);
      if (geraden) velden.potje = geraden;
    }
    if (!Object.keys(velden).length) return t;

    const nieuw = { ...t, ...velden, bijgewerkt: stempel("transacties", t) };
    gewijzigd.push(nieuw);
    return nieuw;
  });

  if (alleenTellen || !gewijzigd.length) return gewijzigd.length;

  state.transacties = bijgewerkt;
  meld();
  if (opslagWerkt) await dbZetVeel("transacties", gewijzigd);
  for (const t of gewijzigd) Sync.zetRemote("transacties", t);
  return gewijzigd.length;
}

/* =====================================================================
   PERSONEN — wie doen er mee in dit huishouden
   ===================================================================== */
export async function zetPersonen(personen) {
  await zetInstelling({ personen });
}

/* =====================================================================
   IN- EN UITVOER
   ===================================================================== */
export function alsBackup() {
  return JSON.stringify({
    app: "geldzaken",
    versie: 1,
    gemaakt: new Date().toISOString(),
    instellingen: state.instellingen,
    transacties: state.transacties,
    terugkerend: state.terugkerend,
    potjes: state.potjes,
    doelen: state.doelen,
    rekeningen: state.rekeningen,
    categorieen: state.categorieen,
    regels: state.regels,
  }, null, 2);
}

export async function herstelBackup(tekst, { vervang = false } = {}) {
  const data = JSON.parse(tekst);
  if (data.app !== "geldzaken") throw new Error("Dit is geen back-up van Geldzaken.");

  /* Wat er al stond, want in een huishouden moet ook bij de anderen weg
     wat je hier vervangt — en wat je terugzet moet nieuwer zijn. */
  const stond = new Map(COLLECTIES.map(n => [n, new Map(state[n].map(r => [r.id, r]))]));
  if (vervang) {
    for (const naam of COLLECTIES) {
      const blijft = new Set((data[naam] || []).map(r => r?.id));
      state[naam] = [];
      if (opslagWerkt) await dbLeeg(naam);
      for (const [id, r] of stond.get(naam)) if (!blijft.has(id)) Sync.wisRemote(naam, id, r.bijgewerkt);
    }
  }

  let aantal = 0;
  for (const naam of COLLECTIES) {
    const records = (data[naam] || []).filter(r => r && r.id)
      .map(r => ({ ...r, bijgewerkt: stempel(naam, r, stond.get(naam).get(r.id)) }));
    if (!records.length) continue;
    const lokaal = new Map(state[naam].map(r => [r.id, r]));
    for (const r of records) { lokaal.set(r.id, r); aantal++; }
    state[naam] = [...lokaal.values()];
    if (opslagWerkt) await dbZetVeel(naam, records);
    for (const r of records) Sync.zetRemote(naam, r);
  }

  if (data.instellingen) await zetInstelling({ ...data.instellingen, id: "app" });
  meld();
  return aantal;
}

/* Transacties als CSV, met puntkomma's zodat Excel in Nederland er
   meteen kolommen van maakt. */
export function alsCSV(transacties = state.transacties) {
  const veilig = w => {
    const s = String(w ?? "");
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const kop = ["datum", "omschrijving", "bedrag", "soort", "categorie", "rekening", "potje", "doel", "persoon", "notitie"];
  const regels = [...transacties]
    .sort((a, b) => b.datum.localeCompare(a.datum))
    .map(t => [
      t.datum,
      t.omschrijving,
      String(Number(t.bedrag) || 0).replace(".", ","),
      t.soort,
      categorieNaam(t.categorie),
      state.rekeningen.find(r => r.id === t.rekening)?.naam || "",
      state.potjes.find(p => p.id === t.potje)?.naam || "",
      state.doelen.find(d => d.id === t.doel)?.naam || "",
      t.persoon || "",
      t.notitie || "",
    ].map(veilig).join(";"));
  return [kop.join(";"), ...regels].join("\n");
}

/* Alles wissen — alleen vanuit de instellingen, met bevestiging. */
export async function wisAlles() {
  for (const naam of COLLECTIES) {
    const weg = state[naam];
    state[naam] = [];
    if (opslagWerkt) await dbLeeg(naam);
    for (const r of weg) Sync.wisRemote(naam, r.id, r.bijgewerkt);
  }
  await zetStandaardCategorieen();
  meld();
}

/* =====================================================================
   ZOEKEN
   ===================================================================== */
export function zoek(tekst, { soort = "", categorie: cat = "", maand = "", persoon = "", rekening = "" } = {}) {
  const naald = normaliseer(tekst);
  return state.transacties
    .filter(t => {
      if (soort && t.soort !== soort) return false;
      if (cat && t.categorie !== cat) return false;
      if (maand && maandVan(t.datum) !== maand) return false;
      if (persoon && t.persoon !== persoon) return false;
      if (rekening && t.rekening !== rekening && t.naarRekening !== rekening) return false;
      if (!naald) return true;
      return normaliseer(t.omschrijving).includes(naald) ||
             normaliseer(t.notitie).includes(naald) ||
             normaliseer(categorieNaam(t.categorie)).includes(naald) ||
             String(t.bedrag).includes(naald);
    })
    .sort((a, b) => b.datum.localeCompare(a.datum) || (b.aangemaakt || 0) - (a.aangemaakt || 0));
}

/* Omschrijvingen die je vaker gebruikt, voor de suggesties bij het
   toevoegen. */
export function vaakGebruikt(soort = "uitgave", aantal = 8) {
  const tellingen = new Map();
  for (const t of state.transacties) {
    if (t.soort !== soort || !t.omschrijving) continue;
    const sleutel = t.omschrijving.trim();
    const vorig = tellingen.get(sleutel) || { aantal: 0, transactie: t };
    vorig.aantal++;
    if (t.datum > vorig.transactie.datum) vorig.transactie = t;
    tellingen.set(sleutel, vorig);
  }
  return [...tellingen.entries()]
    .sort((a, b) => b[1].aantal - a[1].aantal)
    .slice(0, aantal)
    .map(([naam, info]) => ({ naam, ...info }));
}
