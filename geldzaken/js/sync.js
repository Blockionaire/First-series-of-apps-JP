/* =====================================================================
   GELDZAKEN — samen één huishouden
   =====================================================================
   Je eigen telefoon blijft de baas: alles staat in de lokale database en
   de app werkt zonder internet en zonder account. Wie een huishouden
   maakt krijgt daar een versleutelde kopie bovenop, waar de telefoons
   van de huisgenoten hun wijzigingen doorheen sturen.

   Dit bestand doet vier dingen:

     1. inloggen (Firebase Authentication)
     2. een huishouden maken, erbij komen, en wie er bij mag
     3. wat hier verandert versturen, en wat elders verandert ophalen
     4. onthouden wat er nog verstuurd moet worden

   Er wordt niets van Google geladen zolang je geen huishouden hebt en
   het scherm daarvoor niet opent.

   Wat de database te zien krijgt: je e-mailadres, je naam, wie er bij
   elkaar horen, en een hoop onleesbare vakjes. Zie kluis.js. Wie waar
   bij mag staat in firestore.rules; dit bestand is de nette voorkant.
   ===================================================================== */

import { dbHaal, dbZet, dbWis, LOKAAL } from "./db.js";
import * as Kluis from "./kluis.js";
import { spoorBij } from "./util.js";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2";
const SLEUTEL = "huishouden";

/* Hoeveel vakjes er in één keer weg mogen. Firestore staat er 500 toe. */
const PER_KEER = 300;
/* We vragen steeds alleen wat er nieuw is. Twee telefoons kunnen net
   door elkaar heen schrijven, dus kijken we telkens een stukje terug. */
const OVERLAP = 5 * 60_000;

export const sync = {
  beschikbaar: false,   // is er een Firebase-project ingesteld?
  geladen: false,       // is de SDK er?
  aan: false,           // hoort dit apparaat bij een huishouden?

  /* uit          geen huishouden
     laden        we weten het nog niet
     uitgelogd    wel een huishouden, niet ingelogd
     wacht        toegang gevraagd
     kiezen       toegelaten; wat doen we met wat hier al stond?
     actief       binnen
     geweigerd, geblokkeerd
     weg          niet (meer) bekend als lid */
  status: "uit",
  rol: "",
  beheerder: false,
  lid: null,
  leden: [],
  gebruiker: null,      // { uid, email, bevestigd, naam }
  elders: false,        // dit account hoort al ergens bij, maar niet op dit apparaat

  verbonden: false,     // kwam er sinds de start iets van de server?
  bezig: false,
  wachtrij: 0,          // wijzigingen die nog weg moeten
  onleesbaar: 0,
  voortgang: "",
  fout: null,
};

/* Wat dit apparaat onthoudt. Staat in de lokale opslag die nooit
   gedeeld wordt, net als de sleutels van je bank. */
let hier = null;
/* { id, geheim: [..], hid, uid, rol, status, gemaakt, binnen, stand,
     uit: { "collectie/id": tijd }, graven: { "collectie/id": tijd } } */

let kluis = null;
let FB = null;
let fbBelofte = null;
let stopLid = null, stopLeden = null, stopGegevens = null;
let inlogWerk = Promise.resolve();
let bij = false;              // zijn we bij met wat er op de server staat?
let winkel = null;            // de functies van store.js

/* ---------------------------------------------------------------
   Configuratie en opstarten
   --------------------------------------------------------------- */
export function configuratie() {
  const cfg = window.GELDZAKEN_CONFIG?.firebase;
  if (!cfg || !cfg.apiKey || !cfg.projectId || String(cfg.apiKey).startsWith("PLAK")) return null;
  return cfg;
}

const meld = () => winkel?.meld();

export async function start(functies) {
  winkel = functies;
  sync.beschikbaar = !!configuratie();

  try { hier = await dbHaal(LOKAAL, SLEUTEL) || null; } catch { hier = null; }
  if (hier) {
    kluis = await Kluis.openKluis(new Uint8Array(hier.geheim));
    toonHier();
    sync.status = "laden";
  }
  meld();

  /* Zonder huishouden laden we niets. */
  if (hier && sync.beschikbaar) verbind().catch(() => {});
}

function toonHier() {
  sync.aan = !!hier;
  sync.rol = hier?.rol || "";
  sync.beheerder = hier?.rol === "beheerder";
  sync.wachtrij = Object.keys(hier?.uit || {}).length;
}

async function onthoud() {
  toonHier();
  if (!hier) return;
  try { await dbZet(LOKAAL, { ...hier, id: SLEUTEL }); } catch { /* dan alleen tot je sluit */ }
}

async function vergeetHier() {
  stopAlles();
  hier = null; kluis = null;
  Object.assign(sync, { status: "uit", lid: null, leden: [], voortgang: "", onleesbaar: 0, fout: null, elders: false });
  toonHier();
  try { await dbWis(LOKAAL, SLEUTEL); } catch { /* niets aan te doen */ }
  meld();
}

/* De SDK ophalen en luisteren of je bent ingelogd. Mag zo vaak worden
   aangeroepen als je wilt; het gebeurt één keer. */
export function verbind() {
  if (!sync.beschikbaar) return Promise.reject(new Error("Samen bijhouden is in deze app nog niet aangezet."));
  fbBelofte ||= (async () => {
    const cfg = configuratie();
    const [appMod, auth_, db_] = await Promise.all([
      import(`${SDK}/firebase-app.js`),
      import(`${SDK}/firebase-auth.js`),
      import(`${SDK}/firebase-firestore.js`),
    ]);
    const app = appMod.initializeApp(cfg, "huishouden");
    /* Zonder de onderdelen voor inloggen via een pop-up: die gebruiken
       we niet, en ze halen extra code van buiten binnen. */
    const auth = auth_.initializeAuth(app, {
      persistence: [auth_.indexedDBLocalPersistence, auth_.browserLocalPersistence, auth_.inMemoryPersistence],
    });
    auth.languageCode = "nl";
    const db = db_.getFirestore(app);

    const proef = window.GELDZAKEN_CONFIG?.emulator;
    if (proef && ["127.0.0.1", "localhost"].includes(location.hostname)) {
      auth_.connectAuthEmulator(auth, proef.auth, { disableWarnings: true });
      db_.connectFirestoreEmulator(db, ...proef.firestore);
    }

    FB = { auth, db, auth_, db_ };
    sync.geladen = true;
    await new Promise(klaar => {
      let eerste = true;
      auth_.onAuthStateChanged(auth, async g => {
        inlogWerk = opInloggen(g).catch(e => { sync.fout = foutTekst(e); meld(); });
        await inlogWerk;
        if (eerste) { eerste = false; klaar(); }
      });
    });
  })().catch(e => {
    fbBelofte = null;             // offline gestart: later nog eens
    sync.fout = navigator.onLine === false ? null : "De verbinding met de database kon niet worden opgezet.";
    spoorBij(`huishouden: laden lukte niet — ${e?.message || e}`);
    meld();
    throw e;
  });
  return fbBelofte;
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    if (hier && !FB && sync.beschikbaar) verbind().catch(() => {});
    else plan(500);
  });
}

async function opInloggen(g) {
  stopAlles();
  sync.lid = null; sync.leden = []; sync.elders = false;
  sync.gebruiker = g ? { uid: g.uid, email: g.email || "", bevestigd: g.emailVerified, naam: g.displayName || "" } : null;

  if (!g) {
    if (hier) sync.status = "uitgelogd";
    return meld();
  }

  /* Heb je intussen op de link in de mail getikt, dan weet dit apparaat
     dat pas na navragen. */
  if (!g.emailVerified) await versAccount(g);

  if (hier) volgLid();
  else zoekElders();
  meld();
}

async function versAccount(g = FB?.auth.currentUser) {
  if (!g) return false;
  try {
    await g.reload();
    if (g.emailVerified) {
      await g.getIdToken(true);
      if (sync.gebruiker) sync.gebruiker.bevestigd = true;
    }
  } catch { /* geen bereik; dan blijft het zoals het was */ }
  return g.emailVerified;
}

async function zoekElders() {
  try {
    const s = await FB.db_.getDocFromServer(plek("gebruikers", sync.gebruiker.uid));
    sync.elders = s.exists() && !hier;
    meld();
  } catch { /* niet belangrijk */ }
}

const plek = (...p) => FB.db_.doc(FB.db, ...p);
const huis = (...p) => plek("huishoudens", kluis.id, ...p);

/* ---------------------------------------------------------------
   Account
   --------------------------------------------------------------- */
export async function registreren(email, wachtwoord, naam) {
  await verbind();
  const { auth, auth_ } = FB;
  const uit = await auth_.createUserWithEmailAndPassword(auth, email.trim(), wachtwoord);
  try { await auth_.updateProfile(uit.user, { displayName: kortNaam(naam) }); } catch { /* mag mislukken */ }
  await ingelogdAls(uit.user);
  sync.gebruiker.naam = kortNaam(naam);
  try { await auth_.sendEmailVerification(uit.user); } catch { /* mag mislukken */ }
}

export async function inloggen(email, wachtwoord) {
  await verbind();
  const uit = await FB.auth_.signInWithEmailAndPassword(FB.auth, email.trim(), wachtwoord);
  await ingelogdAls(uit.user);
}

/* Wachten tot ook de rest van de app weet dat je binnen bent. Wie hierna
   meteen een huishouden maakt heeft dat nodig. */
async function ingelogdAls(u) {
  for (let i = 0; i < 100 && sync.gebruiker?.uid !== u.uid; i++) await new Promise(k => setTimeout(k, 20));
  await inlogWerk;
}

export async function wachtwoordVergeten(email) {
  await verbind();
  await FB.auth_.sendPasswordResetEmail(FB.auth, email.trim());
}

export async function stuurBevestigingsmail() {
  if (!FB?.auth.currentUser) throw new Error("Je bent niet ingelogd.");
  await FB.auth_.sendEmailVerification(FB.auth.currentUser);
}

export async function isBevestigd() {
  const ja = await versAccount();
  if (ja && hier) await tikAanwezig(true);
  meld();
  return ja;
}

async function opnieuwAanmelden(wachtwoord) {
  const { auth, auth_ } = FB || {};
  if (!auth?.currentUser) throw new Error("Je bent niet ingelogd.");
  await auth_.reauthenticateWithCredential(auth.currentUser,
    auth_.EmailAuthProvider.credential(auth.currentUser.email, wachtwoord));
}

export async function wijzigWachtwoord(huidig, nieuw) {
  await opnieuwAanmelden(huidig);
  await FB.auth_.updatePassword(FB.auth.currentUser, nieuw);
}

/* Uitloggen laat je huishouden op dit apparaat staan. Wat je intussen
   invoert wacht netjes tot je terug bent. */
export async function uitloggen() {
  if (!FB) return;
  stopAlles();
  await FB.auth_.signOut(FB.auth);
}

/* Het hele account weg. Eerst uit het huishouden, anders blijft daar
   een lid staan dat niet meer bestaat. */
export async function verwijderAccount(wachtwoord) {
  await opnieuwAanmelden(wachtwoord);
  if (hier) await verlaat();
  const g = FB.auth.currentUser;
  try { await FB.db_.deleteDoc(plek("gebruikers", g.uid)); } catch { /* bestond niet */ }
  await FB.auth_.deleteUser(g);
}

const kortNaam = n => String(n || "").trim().slice(0, 60);
const mijnNaam = () => kortNaam(sync.gebruiker?.naam) || kortNaam(String(sync.gebruiker?.email).split("@")[0]) || "Huisgenoot";

function overMij() {
  const { serverTimestamp } = FB.db_;
  return {
    email: FB.auth.currentUser.email,
    bevestigd: FB.auth.currentUser.emailVerified,
    naam: mijnNaam(),
    gezien: serverTimestamp(),
  };
}

/* ---------------------------------------------------------------
   Een huishouden maken
   --------------------------------------------------------------- */
let maakt = false;

export async function maakHuishouden() {
  if (hier) throw new Error("Dit apparaat hoort al bij een huishouden.");
  await verbind();
  if (!sync.gebruiker) throw new Error("Log eerst in.");

  /* Meteen een vraag aan de server: zo weten we dat er verbinding is
     vóór we iets beginnen. */
  await FB.db_.getDocFromServer(plek("gebruikers", sync.gebruiker.uid));

  const geheim = Kluis.nieuwGeheim();
  kluis = await Kluis.openKluis(geheim);
  hier = {
    geheim: [...geheim], hid: kluis.id, uid: sync.gebruiker.uid,
    rol: "beheerder", status: "maken", binnen: true, stand: 0, uit: {}, graven: {},
  };
  /* Eerst hier bewaren, dan pas daar. Valt de verbinding ertussen weg,
     dan staat er nooit een huishouden waar niemand de code van heeft. */
  for (const s of winkel.alleSleutels()) hier.uit[s] = Date.now();
  maakt = true;
  try {
    await onthoud();
    await schrijfHuishouden();
  } catch (e) {
    await vergeetHier();
    throw e;
  } finally { maakt = false; }
  volgLid();
  meld();
}

async function schrijfHuishouden() {
  const { writeBatch, serverTimestamp } = FB.db_;
  const batch = writeBatch(FB.db);
  batch.set(huis(), { gemaakt: serverTimestamp() });
  batch.set(huis("leden", sync.gebruiker.uid),
    { ...overMij(), aangemeld: serverTimestamp(), status: "actief", rol: "beheerder" });
  batch.set(plek("gebruikers", sync.gebruiker.uid), { hid: kluis.id });
  await batch.commit();
  hier.status = "actief";
  await onthoud();
}

/* ---------------------------------------------------------------
   Erbij komen
   --------------------------------------------------------------- */
export async function vraagToegang(code) {
  const geheim = await Kluis.vanCode(code);
  if (!geheim) throw new Error("Die code klopt niet. Neem hem helemaal over; het zijn 28 letters en cijfers.");
  await verbind();
  if (!sync.gebruiker) throw new Error("Log eerst in.");

  const nieuw = await Kluis.openKluis(geheim);
  if (hier && hier.hid !== nieuw.id) throw new Error("Dit apparaat hoort al bij een ander huishouden. Verlaat dat eerst.");

  const { getDocFromServer, setDoc, writeBatch, serverTimestamp } = FB.db_;
  const uid = sync.gebruiker.uid;
  const mijn = plek("huishoudens", nieuw.id, "leden", uid);
  const bestaat = await getDocFromServer(mijn);

  if (!bestaat.exists()) {
    try {
      await setDoc(mijn, { ...overMij(), aangemeld: serverTimestamp(), status: "wacht", rol: "kijker" });
    } catch (e) {
      if (e?.code === "permission-denied") throw new Error("Dit huishouden bestaat niet (meer). Vraag om een nieuwe uitnodiging.");
      throw e;
    }
  }
  const batch = writeBatch(FB.db);
  batch.set(plek("gebruikers", uid), { hid: nieuw.id });
  await batch.commit();

  if (!hier) {
    hier = { geheim: [...geheim], hid: nieuw.id, uid, rol: "kijker", status: "wacht",
             binnen: false, stand: 0, uit: {}, graven: {} };
  }
  hier.uid = uid;
  kluis = nieuw;
  await onthoud();
  sync.elders = false;
  sync.status = "laden";
  volgLid();
  meld();
}

/* ---------------------------------------------------------------
   Je eigen lidmaatschap volgen
   ---------------------------------------------------------------
   Een live abonnement: word je toegelaten, dan gaat de deur binnen een
   seconde open zonder dat je iets hoeft te doen.
   --------------------------------------------------------------- */
function volgLid() {
  stopAlles();
  const ik = sync.gebruiker.uid;
  stopLid = FB.db_.onSnapshot(huis("leden", ik), { includeMetadataChanges: true }, snap => {
    /* Zonder verbinding zegt de SDK "bestaat niet". Dat weten we dan
       alleen niet, en dus doen we er niets mee. */
    if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
    verwerkLid(snap).catch(e => { sync.fout = foutTekst(e); meld(); });
  }, e => { sync.fout = foutTekst(e); meld(); });
}

async function verwerkLid(snap) {
  if (!hier) return;
  if (!snap.exists()) {
    if (hier.status === "maken") { if (!maakt) await schrijfHuishouden(); return; }
    stopInhoud();
    sync.lid = null;
    sync.status = "weg";
    return meld();
  }

  const lid = { uid: snap.id, ...snap.data() };
  sync.lid = lid;
  hier.status = lid.status;
  hier.rol = lid.rol;
  hier.uid = lid.uid;
  await onthoud();

  if (lid.status !== "actief") {
    stopInhoud();
    sync.status = lid.status;
    return meld();
  }

  startLeden();
  if (!hier.binnen) {
    /* Net toegelaten. Staat hier al een eigen boekhouding, dan beslis
       jij wat daarmee gebeurt. Is het leeg, dan is er niets te kiezen. */
    if (winkel.heeftEigenGegevens()) { sync.status = "kiezen"; return meld(); }
    return komBinnen("vervang");
  }

  /* Van bewerker naar kijker: wat nog niet weg was gaat ook niet meer
     weg. Dan klopt wat hier staat niet met de rest, dus halen we het
     opnieuw op. */
  if (lid.rol === "kijker" && Object.keys(hier.uit).length) return komBinnen("vervang");

  sync.status = "actief";
  meld();
  tikAanwezig();
  startGegevens();
}

let laatstGetikt = 0;
async function tikAanwezig(nu = false) {
  if (!sync.lid || (!nu && Date.now() - laatstGetikt < 6 * 3600_000)) return;
  laatstGetikt = Date.now();
  try { await FB.db_.updateDoc(huis("leden", sync.gebruiker.uid), overMij()); } catch { /* niet belangrijk */ }
}

function startLeden() {
  if (stopLeden) return;
  stopLeden = FB.db_.onSnapshot(FB.db_.collection(FB.db, "huishoudens", kluis.id, "leden"), snap => {
    sync.leden = snap.docs.map(d => ({ uid: d.id, ...d.data() }));
    meld();
  }, () => { stopLeden = null; });
}

function stopInhoud() {
  for (const stop of [stopLeden, stopGegevens]) { try { stop?.(); } catch { /* al gestopt */ } }
  stopLeden = stopGegevens = null;
  bij = false;
  sync.verbonden = false;
  sync.leden = [];
}

function stopAlles() {
  stopInhoud();
  try { stopLid?.(); } catch { /* al gestopt */ }
  stopLid = null;
}

/* ---------------------------------------------------------------
   Voor het eerst binnen: alles ophalen
   ---------------------------------------------------------------
   vervang  wat hier stond maakt plaats voor het huishouden
   samen    het huishouden gaat voor, en wat alleen hier stond gaat mee
   --------------------------------------------------------------- */
const vakkenPad = () => FB.db_.collection(FB.db, "huishoudens", kluis.id, "gegevens");

export async function komBinnen(hoe) {
  if (!hier || sync.lid?.status !== "actief") throw new Error("Je bent nog niet toegelaten.");
  stopGegevens?.(); stopGegevens = null; bij = false;
  sync.voortgang = "Het huishouden wordt opgehaald…";
  sync.status = "laden";
  meld();
  try {
    const snap = await FB.db_.getDocsFromServer(vakkenPad());
    const { stukken, stand } = await openVakken(snap.docs);

    await winkel.neemHuishoudenOver(stukken, hoe);

    hier.graven = {};
    for (const s of stukken) if (!s.r) hier.graven[s.c + "/" + s.id] = s.t;
    hier.uit = {};
    if (hoe === "samen" && magSturen()) {
      const daar = new Set(stukken.map(s => s.c + "/" + s.id));
      for (const s of winkel.alleSleutels()) if (!daar.has(s)) hier.uit[s] = Date.now();
    }
    hier.stand = stand;
    hier.binnen = true;
    await onthoud();
    sync.status = "actief";
    sync.fout = null;
    startGegevens();
  } catch (e) {
    sync.status = hier?.binnen ? "actief" : "kiezen";
    sync.fout = foutTekst(e);
    throw e;
  } finally {
    sync.voortgang = "";
    meld();
  }
}

/* Van bytes naar records. Gaat er één niet open, dan slaan we die over
   en zeggen we het; de rest hoort daar niet onder te lijden. */
async function openVakken(docs) {
  let stand = hier.stand || 0, mis = 0;
  const stukken = [];
  for (const d of docs) {
    if (d.metadata.hasPendingWrites) continue;
    const data = d.data();
    if (data.g) stand = Math.max(stand, data.g.toMillis());
    try {
      const s = await kluis.vanSlot(d.id, data.d.toUint8Array());
      if (await kluis.vak(s.c, s.id) !== d.id) throw new Error("staat op de verkeerde plek");
      stukken.push(s);
    } catch { mis++; }
  }
  if (mis) { sync.onleesbaar += mis; spoorBij(`huishouden: ${mis} vakjes gingen niet open`); }
  return { stukken, stand };
}

/* ---------------------------------------------------------------
   Meeluisteren
   --------------------------------------------------------------- */
let rij = Promise.resolve();      // binnenkomend werk, netjes na elkaar

function startGegevens() {
  if (stopGegevens || !hier?.binnen) return;
  const { query, where, onSnapshot, Timestamp } = FB.db_;
  const vanaf = Timestamp.fromMillis(Math.max(0, (hier.stand || 0) - OVERLAP));
  const dezeKluis = kluis;

  stopGegevens = onSnapshot(query(vakkenPad(), where("g", ">", vanaf)), { includeMetadataChanges: true }, snap => {
    const docs = snap.docChanges().filter(c => c.type !== "removed").map(c => c.doc);
    const vanServer = !snap.metadata.fromCache;
    if (sync.verbonden !== vanServer) { sync.verbonden = vanServer; meld(); }

    rij = rij.then(async () => {
      if (kluis !== dezeKluis || !hier) return;
      if (docs.length) {
        const { stukken, stand } = await openVakken(docs);
        if (kluis !== dezeKluis || !hier) return;
        await verwerkStukken(stukken);
        if (stand > (hier.stand || 0) || stukken.length) { hier.stand = Math.max(stand, hier.stand || 0); await onthoud(); }
      }
      if (vanServer && !bij) { bij = true; sync.fout = null; meld(); }
      plan();
    }).catch(e => { sync.fout = foutTekst(e); meld(); });
  }, e => {
    stopGegevens = null; bij = false; sync.verbonden = false;
    /* Geen rechten meer: dat vertelt je eigen lidmaatschap al. */
    if (e?.code !== "permission-denied") { sync.fout = foutTekst(e); meld(); }
  });
}

/* De laatste wijziging wint, op de tijd die in het record staat. Is wat
   hier staat nieuwer dan wat er binnenkomt, dan sturen we het onze nog
   eens: zo komen alle telefoons altijd op hetzelfde uit. */
async function verwerkStukken(stukken) {
  const nieuw = [];
  for (const s of stukken) {
    const k = s.c + "/" + s.id;
    const daar = s.t || 0;
    const hierT = winkel.tijdVan(s.c, s.id) ?? hier.graven[k] ?? -1;
    if (daar > hierT) {
      delete hier.uit[k];
      if (s.r) delete hier.graven[k]; else hier.graven[k] = daar;
      nieuw.push(s);
    } else if (daar < hierT && magSturen()) {
      hier.uit[k] ??= Date.now();
    }
  }
  if (nieuw.length) await winkel.verwerkRemote(nieuw);
}

/* ---------------------------------------------------------------
   Versturen
   ---------------------------------------------------------------
   Elke wijziging komt eerst in een lijstje dat ook het afsluiten van de
   app overleeft. Pas als de server het heeft gaat hij eraf.
   --------------------------------------------------------------- */
const magSturen = () => !!hier && ["beheerder", "bewerker"].includes(hier.rol);

let bewaarKlok = 0;
function onthoudStraks() {
  toonHier();
  clearTimeout(bewaarKlok);
  bewaarKlok = setTimeout(onthoud, 30);
}

/* Een volgnummer dat altijd oploopt, ook binnen dezelfde milliseconde:
   daaraan zien we of iets tijdens het versturen opnieuw is veranderd. */
let volgnr = 0;
const volgende = () => (volgnr = Math.max(Date.now(), volgnr + 1));

export function zetRemote(collectie, record) {
  if (!hier?.binnen || !magSturen()) return;
  const k = collectie + "/" + record.id;
  hier.uit[k] = volgende();
  delete hier.graven[k];
  onthoudStraks();
  plan();
}

export function wisRemote(collectie, id, laatste = 0) {
  if (!hier?.binnen || !magSturen()) return;
  const k = collectie + "/" + id;
  hier.uit[k] = volgende();
  hier.graven[k] = Math.max(Date.now(), laatste + 1);
  onthoudStraks();
  plan();
}

/* Mag dit apparaat iets wijzigen? Zonder huishouden altijd. Erin alleen
   als je er meer bent dan kijker. Zolang je nog wacht is wat hier staat
   gewoon van jou. */
export const magBewerken = () => !hier?.binnen || magSturen();

/* Wanneer is dit hier weggegooid? Komt het later terug — een back-up
   bijvoorbeeld — dan moet het nieuwer zijn dan dat. */
export const grafTijd = (collectie, id) => hier?.graven?.[collectie + "/" + id] || 0;

let stuurKlok = 0, stuurt = false;
function plan(ms = 400) {
  if (!hier?.binnen) return;
  clearTimeout(stuurKlok);
  stuurKlok = setTimeout(() => verstuur(), ms);
}

async function verstuur() {
  if (stuurt || !bij || !FB || !magSturen() || sync.status !== "actief") return;
  const sleutels = Object.entries(hier.uit).slice(0, PER_KEER);
  if (!sleutels.length) { if (sync.bezig) { sync.bezig = false; meld(); } return; }

  stuurt = true;
  sync.bezig = true;
  meld();
  const dezeKluis = kluis;
  let wacht = 0;
  try {
    const { writeBatch, serverTimestamp, Bytes } = FB.db_;
    const batch = writeBatch(FB.db);
    for (const [k] of sleutels) {
      const snee = k.indexOf("/");
      const c = k.slice(0, snee), id = k.slice(snee + 1);
      const r = winkel.haalRecord(c, id);
      const inhoud = r ? { c, id, t: winkel.tijdVan(c, id) || 0, r } : { c, id, t: hier.graven[k] || Date.now() };
      const vak = await dezeKluis.vak(c, id);
      const d = await dezeKluis.opSlot(vak, inhoud);
      batch.set(huis("gegevens", vak), { d: Bytes.fromUint8Array(d), g: serverTimestamp() });
    }
    await batch.commit();
    if (kluis !== dezeKluis || !hier) return;
    /* Is iets tijdens het versturen wéér veranderd, dan blijft het staan. */
    for (const [k, toen] of sleutels) if (hier.uit[k] === toen) delete hier.uit[k];
    sync.fout = null;
    await onthoud();
  } catch (e) {
    wacht = 20_000;
    if (kluis === dezeKluis) sync.fout = foutTekst(e);
    spoorBij(`huishouden: versturen lukte niet — ${e?.code || e?.message}`);
  } finally {
    stuurt = false;
    if (hier && Object.keys(hier.uit).length) plan(wacht || 50);
    else sync.bezig = false;
    toonHier();
    meld();
  }
}

/* Alles nog eens naast elkaar leggen. Voor als je denkt dat er iets
   niet klopt: haalt het hele huishouden op en vergelijkt elk record. */
export async function trekGelijk() {
  if (!hier?.binnen || sync.status !== "actief") throw new Error("Je bent niet verbonden met je huishouden.");
  sync.onleesbaar = 0;
  const snap = await FB.db_.getDocsFromServer(vakkenPad());
  const { stukken } = await openVakken(snap.docs);
  await verwerkStukken(stukken);
  if (magSturen()) {
    const daar = new Set(stukken.map(s => s.c + "/" + s.id));
    for (const s of winkel.alleSleutels()) if (!daar.has(s)) hier.uit[s] ??= Date.now();
  }
  await onthoud();
  plan(0);
  meld();
  return snap.size;
}

/* ---------------------------------------------------------------
   Uitnodigen en wie erbij mag
   --------------------------------------------------------------- */
export async function uitnodiging() {
  if (!hier) return null;
  const code = await Kluis.alsCode(new Uint8Array(hier.geheim));
  return { code, link: `${location.origin}${location.pathname}#/uitnodiging/${code}` };
}

const zetLid = (uid, velden) => FB.db_.updateDoc(huis("leden", uid), velden);
export const laatToe = (uid, rol) => zetLid(uid, { status: "actief", rol });
export const zetRol = (uid, rol) => zetLid(uid, { rol });
export const weiger = uid => zetLid(uid, { status: "geweigerd", rol: "kijker" });
export const blokkeer = uid => zetLid(uid, { status: "geblokkeerd" });
export const verwijderLid = uid => FB.db_.deleteDoc(huis("leden", uid));

const anderen = () => sync.leden.filter(l => l.uid !== sync.gebruiker?.uid && l.status === "actief");

/* Mag je weg zonder dat er een huishouden zonder beheerder overblijft? */
export const laatsteBeheerder = () =>
  sync.beheerder && anderen().length > 0 && !anderen().some(l => l.rol === "beheerder");

export const alleen = () => anderen().length === 0;

/* Weggaan. Ben je de enige, dan verdwijnt het huishouden uit de
   database: er is dan niemand meer die erbij kan. */
export async function verlaat() {
  if (!hier) return;
  if (sync.status === "actief") {
    if (laatsteBeheerder()) throw new Error("Maak eerst iemand anders beheerder. Anders kan niemand er nog leden bij laten.");
    if (sync.beheerder && alleen()) return hefOp();
  }
  await weg();
  await vergeetHier();
  zoekElders();

  async function weg() {
    if (!sync.gebruiker) throw new Error("Log eerst in, anders blijf je in de lijst van het huishouden staan.");
    try { await FB.db_.deleteDoc(huis("leden", sync.gebruiker.uid)); }
    catch (e) { if (e?.code !== "permission-denied") throw e; }
    try { await FB.db_.deleteDoc(plek("gebruikers", sync.gebruiker.uid)); } catch { /* niet erg */ }
  }
}

/* Alles uit de database, voor iedereen. Op de telefoons zelf blijft
   staan wat er stond. Eerst de inhoud, het lidmaatschap als laatste:
   breekt het halverwege af, dan kun je het nog eens doen. */
export async function hefOp() {
  if (!sync.beheerder || sync.status !== "actief") throw new Error("Alleen een beheerder kan dit.");
  const { getDocsFromServer, query, limit, writeBatch, collection } = FB.db_;
  const uid = sync.gebruiker.uid;
  stopGegevens?.(); stopGegevens = null; bij = false;
  sync.voortgang = "Het huishouden wordt gewist…"; meld();
  try {
    for (;;) {
      const snap = await getDocsFromServer(query(vakkenPad(), limit(400)));
      if (snap.empty) break;
      const batch = writeBatch(FB.db);
      snap.docs.forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
    const leden = await getDocsFromServer(collection(FB.db, "huishoudens", kluis.id, "leden"));
    try { stopLid?.(); } catch { /* al gestopt */ }
    stopLid = null;
    const batch = writeBatch(FB.db);
    leden.docs.forEach(d => batch.delete(d.ref));
    batch.delete(huis());
    batch.delete(plek("gebruikers", uid));
    await batch.commit();
    await vergeetHier();
  } catch (e) {
    if (hier) volgLid();
    throw e;
  } finally { sync.voortgang = ""; meld(); }
}

/* Alleen dit apparaat laten vergeten dat het ergens bij hoorde. Voor als
   je er al uit bent, of de code kwijt wilt. */
export const maakLos = () => vergeetHier();

/* ---------------------------------------------------------------
   Voor het startscherm
   --------------------------------------------------------------- */
export function signaal() {
  if (!sync.aan) return null;
  const s = (soort, icoon, titel, tekst) => ({ soort, icoon, titel, tekst, route: "#/huishouden" });

  if (sync.beheerder && sync.status === "actief") {
    const w = sync.leden.filter(l => l.status === "wacht");
    if (w.length) return s("let-op", "👋", w.length === 1 ? `${w[0].naam} wil meedoen` : `${w.length} mensen willen meedoen`,
      "Tik om te kijken wie het is en toegang te geven.");
  }
  if (sync.status === "kiezen") return s("goed", "🏠", "Je bent toegelaten", "Tik om het huishouden op te halen.");
  if (sync.status === "uitgelogd") return s("let-op", "🔑", "Je bent uitgelogd",
    "Wat je invoert blijft op deze telefoon tot je weer inlogt. Tik om in te loggen.");
  if (sync.status === "wacht") return s("let-op", "⏳", "Je aanvraag staat klaar", "Zodra je bent toegelaten verschijnen de cijfers vanzelf.");
  if (["weg", "geblokkeerd", "geweigerd"].includes(sync.status)) return s("let-op", "🔒", "Geen toegang tot het huishouden",
    "Wat je hier ziet wordt niet meer bijgewerkt. Tik voor uitleg.");
  return null;
}

/* ---------------------------------------------------------------
   Foutmeldingen in gewoon Nederlands
   --------------------------------------------------------------- */
export function foutTekst(e) {
  const teksten = {
    "auth/invalid-email": "Dat is geen geldig e-mailadres.",
    "auth/missing-email": "Vul je e-mailadres in.",
    "auth/user-not-found": "E-mailadres of wachtwoord klopt niet.",
    "auth/wrong-password": "E-mailadres of wachtwoord klopt niet.",
    "auth/invalid-credential": "E-mailadres of wachtwoord klopt niet.",
    "auth/invalid-login-credentials": "E-mailadres of wachtwoord klopt niet.",
    "auth/email-already-in-use": "Er bestaat al een account met dit e-mailadres. Log daarmee in.",
    "auth/weak-password": "Kies een langer wachtwoord.",
    "auth/too-many-requests": "Te veel pogingen. Probeer het over een paar minuten opnieuw.",
    "auth/network-request-failed": "Geen verbinding. Controleer je internet.",
    "auth/operation-not-allowed": "Inloggen met e-mail staat nog uit in het Firebase-project.",
    "auth/requires-recent-login": "Log even opnieuw in en probeer het daarna nog eens.",
    "permission-denied": "Daar heb je geen rechten voor.",
    "unavailable": "Even geen verbinding met de database.",
    "resource-exhausted": "De gratis ruimte van de database is voor vandaag op. Het gaat morgen vanzelf verder.",
  };
  return teksten[e?.code] || e?.message || "Er ging iets mis.";
}
