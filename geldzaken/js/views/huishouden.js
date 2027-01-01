/* =====================================================================
   GELDZAKEN — samen bijhouden
   =====================================================================
   Eén scherm voor alles wat met je huishouden te maken heeft: er een
   maken, erbij komen met een uitnodiging, iemand toelaten, en er weer
   uit. Zonder huishouden merk je er in de rest van de app niets van.

   De code uit een uitnodiging staat in het adres achter het hekje. Die
   halen we daar meteen weg: hij hoort niet in de geschiedenis van je
   browser te blijven staan, en niet in het spoor van de app.
   ===================================================================== */

import { esc, melding, bevestig, dialoog, downloadTekst, kleurVoor, initialen, datumNL, spoorBij } from "../util.js";
import { state, Sync, alsBackup, meld } from "../store.js";
import { opBeginscherm } from "../bank.js";
import { qrSvg } from "../qr.js";
import { ga } from "../app.js";

export const titel = () => "Samen bijhouden";
export const ondertitel = () => Sync.sync.aan && Sync.sync.status === "actief" ? state.instellingen.huisNaam || "" : "Eén huishouden, meer telefoons";
export const terugknop = true;
export const terugNaar = "#/instellingen";

const ROLLEN = {
  bewerker:  { label: "Mag alles bijhouden", uitleg: "Boekingen, potjes en vaste lasten aanpassen. Kies dit voor je partner." },
  kijker:    { label: "Mag meekijken",       uitleg: "Ziet alles, verandert niets." },
  beheerder: { label: "Beheerder",           uitleg: "Mag alles bijhouden, en mag ook anderen toelaten." },
};

/* Waar je gebleven bent. Het scherm wordt opnieuw getekend zodra er iets
   verandert, dus wat je typt bewaren we hier. */
let wil = "";                 // "maken" | "erbij"
let code = "";
let vorm = "nieuw";           // nieuw | bestaand | vergeten
let velden = { naam: "", email: "", wachtwoord: "" };
let bezig = "";
let fout = "";
let uitnodiging = null;       // { code, link }, alleen als je hem opent

export function opBinnenkomst() {
  fout = ""; uitnodiging = null; velden.wachtwoord = "";
  /* Wie al een account gebruikt wil inloggen zonder eerst te zoeken. */
  if (Sync.sync.beschikbaar) Sync.verbind().catch(() => {});
}

/* Kwam je binnen via een uitnodiging? Dan de code onthouden en het adres
   opruimen. Aangeroepen door app.js, vóór er iets getekend wordt. */
export function vangUitnodiging() {
  if (!/^#\/?uitnodiging\//i.test(location.hash)) return false;
  code = location.hash;
  wil = "erbij";
  history.replaceState(null, "", location.pathname + location.search + "#/huishouden");
  spoorBij("uitnodiging geopend");
  return true;
}

/* ---------------------------------------------------------------
   Tekenen
   --------------------------------------------------------------- */
const alinea = (t, extra = "") => `<p style="font-size:.88rem;color:var(--tekst-zacht);margin:0 0 12px;${extra}">${t}</p>`;
const foutBlok = () => fout ? `<div class="veld__fout" role="alert" style="margin:0 0 12px">${esc(fout)}</div>` : "";
const kaart = (kop, inhoud) => `<div class="kaart">${kop ? `<div class="kaart__kop"><h2>${kop}</h2></div>` : ""}${inhoud}</div>`;
const signaalBlok = (icoon, kop, tekst, soort = "let-op") => `
  <div class="signaal signaal--${soort}" style="margin-bottom:14px">
    <span class="signaal__icoon">${icoon}</span>
    <span><span class="signaal__titel">${kop}</span> <span class="signaal__tekst">${tekst}</span></span>
  </div>`;
const wachtKnop = (naam, label, soort = "knop--primair") =>
  `<button class="knop ${soort} knop--breed" data-${naam} ${bezig ? "disabled" : ""}>${bezig === naam ? "Momentje…" : label}</button>`;

export function html() {
  const s = Sync.sync;

  if (!s.beschikbaar) {
    return (code ? signaalBlok("💌", "Deze uitnodiging werkt nog niet", "Samen bijhouden is in deze versie van de app nog niet aangezet.") : "") +
      kaart("Nog niet aangezet", alinea(`Je cijfers staan nu alleen op dit apparaat. Om ze met een
        huisgenoot te delen is een gratis database nodig, en die moet degene die deze app beheert
        nog instellen. Daarna kun je hier een huishouden maken.`, "margin:0"));
  }

  if (!s.aan) return nogNiets(s);

  switch (s.status) {
    case "laden":       return kaart("", alinea(esc(s.voortgang || (navigator.onLine === false
      ? "Geen verbinding. Je kunt gewoon doorwerken; wat je invoert gaat naar je huisgenoten zodra er weer bereik is."
      : "Even kijken…")), "margin:0")) + foutVanSync(s) + losBlok(s);
    case "uitgelogd":   return uitgelogd();
    case "wacht":       return wachtkamer(s);
    case "kiezen":      return kiezen(s);
    case "actief":      return binnen(s);
    default:            return buiten(s);
  }
}

const foutVanSync = s => s.fout ? signaalBlok("⚠️", "Het lukt even niet", esc(s.fout)) : "";

/* ------------------------- Nog geen huishouden ----------------------- */
function nogNiets(s) {
  if (!wil) {
    return `
      ${s.elders ? signaalBlok("🔑", "Je hoort al bij een huishouden",
        "Alleen kent deze telefoon de code nog niet. Open op je andere telefoon Samen bijhouden → Uitnodigen en vul die code hier in.") : ""}
      ${kaart("Samen één boekhouding", `
        ${alinea("Maak een huishouden en nodig je partner uit. Jullie zien daarna op allebei je telefoons dezelfde potjes, boekingen en doelen, en mogen ze allebei bijwerken.")}
        <ul style="font-size:.86rem;color:var(--tekst-zacht);margin:0 0 14px;padding-left:20px;line-height:1.55">
          <li>Ieder heeft een eigen account. Jij bepaalt wie erbij mag.</li>
          <li>Jullie cijfers gaan versleuteld de telefoon uit. Alleen wie de code van jullie huishouden heeft kan ze lezen. Ook wie deze app beheert kan dat niet.</li>
          <li>Je bankkoppeling blijft op je eigen telefoon.</li>
        </ul>
        <div class="knoprij knoprij--gelijk">
          <button class="knop knop--primair" data-wil="maken">Huishouden maken</button>
          <button class="knop" data-wil="erbij">Ik heb een uitnodiging</button>
        </div>`)}`;
  }

  const maken = wil === "maken";
  const installeren = !maken && !opBeginscherm() && /iPhone|iPad/.test(navigator.userAgent);

  return `
    ${installeren ? kaart("Eerst dit, op een iPhone", `
      ${alinea("De app op je beginscherm en deze pagina in je browser weten niets van elkaar. Wil je Geldzaken als app gebruiken, doe dan de uitnodiging daar:")}
      <ol style="font-size:.86rem;color:var(--tekst-zacht);margin:0 0 14px;padding-left:20px;line-height:1.55">
        <li>Kopieer de code hieronder.</li>
        <li>Staat Geldzaken nog niet op je beginscherm? Tik in Safari op Deel en kies <strong>Zet op beginscherm</strong>.</li>
        <li>Open Geldzaken vanaf je beginscherm, ga naar ⚙️ → Samen bijhouden en tik op <strong>Ik heb een uitnodiging</strong>.</li>
      </ol>
      <button class="knop knop--primair knop--breed" data-kopieer-code>Code kopiëren</button>
      <div class="veld__hint">Liever in de browser blijven? Ga dan hieronder verder.</div>`) : ""}

    ${maken ? "" : kaart("Je uitnodiging", `
      <div class="veld" style="margin:0">
        <label for="hcode">Code of link</label>
        <textarea id="hcode" rows="2" autocapitalize="characters" autocomplete="off" spellcheck="false"
          placeholder="Plak hier de link of de code van 28 tekens">${esc(toonCode(code))}</textarea>
      </div>`)}

    ${s.gebruiker ? kaart(maken ? "Huishouden maken" : "Toegang vragen", `
        ${alinea(`Je bent ingelogd als <strong>${esc(s.gebruiker.email)}</strong>.`)}
        ${maken
          ? alinea("Wat je hier al hebt ingevuld gaat mee. Daarna krijg je een code om iemand uit te nodigen.")
          : alinea("De beheerder van het huishouden ziet je naam en e-mailadres en laat je toe.")}
        ${foutBlok()}
        ${maken ? wachtKnop("maak", "Huishouden maken") : wachtKnop("vraag", "Toegang vragen")}
        <button class="knop knop--stil knop--breed" data-uitloggen style="margin-top:8px">Ander account gebruiken</button>
        <button class="knop knop--stil knop--breed" data-account-weg>Dit account verwijderen</button>`)
      : accountForm(maken ? "Daarna maak je het huishouden." : "Daarna vraag je toegang.")}

    <button class="knop knop--stil knop--breed" data-wil="">Terug</button>`;
}

/* De code uit een link laten zien zoals hij op papier staat. */
const toonCode = c => { const m = /uitnodiging\/([^\s/?#]+)/i.exec(c); return m ? m[1] : c; };

function accountForm(daarna) {
  const knop = { nieuw: "Account maken", bestaand: "Inloggen", vergeten: "Stuur de mail" }[vorm];
  return kaart({ nieuw: "Maak een account", bestaand: "Inloggen", vergeten: "Wachtwoord vergeten" }[vorm], `
    ${alinea(vorm === "vergeten" ? "Je krijgt een mail waarmee je een nieuw wachtwoord kiest." : esc(daarna))}
    <form id="hform" novalidate>
      ${vorm === "nieuw" ? `
        <div class="veld">
          <label for="hnaam">Je naam</label>
          <input type="text" id="hnaam" data-veld="naam" autocomplete="name" maxlength="60" value="${esc(velden.naam)}">
        </div>` : ""}
      <div class="veld">
        <label for="hemail">E-mailadres</label>
        <input type="email" id="hemail" data-veld="email" autocomplete="email" inputmode="email"
               autocapitalize="none" value="${esc(velden.email)}">
      </div>
      ${vorm === "vergeten" ? "" : `
        <div class="veld">
          <label for="hwoord">Wachtwoord</label>
          <input type="password" id="hwoord" data-veld="wachtwoord"
                 autocomplete="${vorm === "nieuw" ? "new-password" : "current-password"}">
          ${vorm === "nieuw" ? `<div class="veld__hint">Minstens 10 tekens, en nergens anders gebruikt.</div>` : ""}
        </div>`}
      ${foutBlok()}
      <button class="knop knop--primair knop--breed" type="submit" ${bezig ? "disabled" : ""}>${bezig === "account" ? "Momentje…" : knop}</button>
    </form>
    <div class="poort__wissel">
      ${vorm === "nieuw" ? `Heb je al een account? <button type="button" data-vorm="bestaand">Inloggen</button>` : `
        Nog geen account? <button type="button" data-vorm="nieuw">Account maken</button>
        ${vorm === "bestaand" ? `<div style="margin-top:8px"><button type="button" data-vorm="vergeten">Wachtwoord vergeten?</button></div>` : ""}`}
    </div>`);
}

/* ------------------------------ Onderweg ----------------------------- */
function uitgelogd() {
  return signaalBlok("🔑", "Je bent uitgelogd", "Wat je invoert blijft op deze telefoon staan en gaat naar je huisgenoten zodra je weer inlogt.")
    + accountForm("Log in met het account waarmee je bij het huishouden hoort.") + losBlok(Sync.sync);
}

function wachtkamer(s) {
  return `
    ${kaart("⏳ Je aanvraag staat klaar", `
      ${alinea("De beheerder van het huishouden ziet je aanvraag onder Samen bijhouden. Zodra je bent toegelaten komt dit scherm vanzelf verder.")}
      ${alinea(`Ingelogd als <strong>${esc(s.gebruiker?.email || "")}</strong>.`, "margin:0")}`)}
    ${mailBlok(s)}
    ${foutVanSync(s)}
    <button class="knop knop--stil knop--breed" data-verlaat>Aanvraag intrekken</button>`;
}

function mailBlok(s) {
  if (!s.gebruiker || s.gebruiker.bevestigd) return "";
  return kaart("Bevestig je e-mailadres", `
    ${alinea(`We hebben een mail gestuurd naar ${esc(s.gebruiker.email)}. Tik op de link daarin. Dan ziet je huisgenoot dat jij het echt bent, en kun je je wachtwoord terughalen als je het vergeet.`)}
    <div class="knoprij knoprij--gelijk">
      <button class="knop" data-mail-check>Ik heb bevestigd</button>
      <button class="knop knop--rand" data-mail>Stuur opnieuw</button>
    </div>`);
}

function kiezen(s) {
  const n = state.transacties.length + state.potjes.length + state.doelen.length + state.terugkerend.length + state.rekeningen.length;
  /* Niets te kiezen, en toch hier: dan is het ophalen blijven steken. */
  if (!n) {
    return `${signaalBlok("🎉", "Je bent toegelaten", "Alleen het ophalen is nog niet gelukt.", "goed")}
      ${foutVanSync(s)}
      ${kaart("", `${foutBlok()}${wachtKnop("haal", "Nog eens proberen")}`)}
      <button class="knop knop--stil knop--breed" data-verlaat>Toch niet meedoen</button>`;
  }
  return `
    ${signaalBlok("🎉", "Je bent toegelaten", "Nog één keuze, want op deze telefoon staat al iets.", "goed")}
    ${kaart("Wat doen we met je eigen gegevens?", `
      ${alinea(`Op deze telefoon staan al ${n} dingen die je zelf hebt ingevuld.`)}
      ${foutBlok()}
      ${wachtKnop("vervang", "Alleen het huishouden gebruiken")}
      <div class="veld__hint" style="margin:6px 0 14px">Wat hier stond wordt vervangen. Je krijgt er eerst een back-up van.</div>
      ${s.rol === "kijker" ? "" : `
        ${wachtKnop("samen", "Samenvoegen", "")}
        <div class="veld__hint" style="margin:6px 0 0">Jouw potjes en boekingen komen erbij, en je huisgenoten zien ze ook. Hadden jullie allebei een potje Boodschappen, dan staan er daarna twee.</div>`}`)}
    <button class="knop knop--stil knop--breed" data-verlaat>Toch niet meedoen</button>`;
}

function buiten(s) {
  const t = {
    weg: ["🔓", "Je hoort niet (meer) bij dit huishouden", "Dit account staat niet in de lijst. Misschien ben je eruit gehaald of is het huishouden opgeheven. Je kunt opnieuw toegang vragen."],
    geweigerd: ["🚫", "Je aanvraag is niet goedgekeurd", "Klopt dat niet, vraag dan de beheerder van het huishouden om je alsnog toe te laten."],
    geblokkeerd: ["🔒", "Je toegang is gepauzeerd", "De beheerder van het huishouden heeft je toegang uitgezet. Zet hij of zij die weer aan, dan gaat het hier vanzelf verder."],
  }[s.status] || ["🔒", "Geen toegang", ""];
  return `
    ${signaalBlok(t[0], t[1], t[2])}
    ${s.status === "weg" ? kaart("", `${foutBlok()}${wachtKnop("opnieuw", "Opnieuw toegang vragen")}`) : ""}
    ${losBlok(s)}
    <button class="knop knop--stil knop--breed" data-uitloggen>Uitloggen</button>`;
}

function losBlok(s) {
  if (s.status === "laden" && !s.fout && navigator.onLine !== false) return "";
  return kaart("Zonder huishouden verder", `
    ${alinea("Deze telefoon vergeet dan het huishouden en de code. Wat er nu staat blijft als eigen kopie bewaard.")}
    <button class="knop knop--rand knop--breed" data-los>Losmaken van het huishouden</button>`);
}

/* ------------------------------- Binnen ------------------------------ */
function binnen(s) {
  const orde = { wacht: 0, actief: 1 };
  const leden = [...s.leden].sort((a, b) => (orde[a.status] ?? 2) - (orde[b.status] ?? 2) || tijd(a.aangemeld) - tijd(b.aangemeld));
  const wachtend = leden.filter(l => l.status === "wacht");
  const actief = leden.filter(l => l.status === "actief");
  const rest = leden.filter(l => !["wacht", "actief"].includes(l.status));

  return `
    ${s.voortgang ? kaart("", alinea(esc(s.voortgang), "margin:0")) : ""}
    ${s.beheerder && wachtend.length ? `
      <div class="sectiekop"><h2>Wil meedoen <span class="label label--letop">${wachtend.length}</span></h2></div>
      ${wachtend.map(l => lidKaart(l, s)).join("")}` : ""}

    ${mailBlok(s)}

    ${s.beheerder ? uitnodigBlok(actief) : ""}

    <div class="sectiekop"><h2>Wie doet er mee</h2></div>
    ${actief.map(l => lidKaart(l, s)).join("") || kaart("", alinea("Even ophalen…", "margin:0"))}
    ${s.beheerder && rest.length ? `
      <details class="uitklap"><summary>Zonder toegang (${rest.length})</summary><div>${rest.map(l => lidKaart(l, s)).join("")}</div></details>` : ""}

    ${kaart("Gelijk houden", `
      <div style="display:flex;justify-content:space-between;gap:10px;font-size:.88rem">
        <span class="dof">Stand</span><strong data-stand>${esc(standTekst(s))}</strong>
      </div>
      ${s.fout ? `<div class="veld__fout" style="margin-top:8px">${esc(s.fout)}</div>` : ""}
      ${s.onleesbaar ? `<div class="veld__fout" style="margin-top:8px">${s.onleesbaar} onderdelen konden niet worden gelezen en zijn overgeslagen.</div>` : ""}
      <button class="knop knop--rand knop--breed" data-gelijk style="margin-top:12px" ${bezig ? "disabled" : ""}>${bezig === "gelijk" ? "Momentje…" : "Alles nalopen"}</button>
      <div class="veld__hint">Alleen nodig als de telefoons iets anders laten zien.</div>`)}

    ${kaart("De code van je huishouden", `
      ${alinea("Alleen hiermee zijn jullie cijfers te openen. Raken alle telefoons én de code kwijt, dan kan niemand ze nog terughalen. Bewaar hem dus ergens veilig, bijvoorbeeld in je wachtwoordenkluis.")}
      <button class="knop knop--breed" data-toon-code>Code bekijken</button>`)}

    ${kaart("Jouw account", `
      <div style="display:flex;justify-content:space-between;gap:10px;font-size:.88rem;margin-bottom:12px">
        <span class="dof">Ingelogd als</span>
        <strong style="text-align:right;overflow:hidden;text-overflow:ellipsis">${esc(s.gebruiker?.email || "")}</strong>
      </div>
      <div class="knoprij knoprij--gelijk">
        <button class="knop knop--klein" data-wachtwoord>Wachtwoord wijzigen</button>
        <button class="knop knop--klein" data-uitloggen>Uitloggen</button>
      </div>`)}

    <details class="uitklap">
      <summary>Stoppen</summary>
      <div style="display:grid;gap:9px">
        ${s.beheerder && Sync.alleen() ? "" : `<button class="knop knop--rand knop--breed" data-verlaat>Huishouden verlaten</button>`}
        ${s.beheerder ? `<button class="knop knop--gevaar knop--breed" data-hef-op>Huishouden opheffen</button>` : ""}
        <button class="knop knop--gevaar knop--breed" data-account-weg>Mijn account verwijderen</button>
      </div>
    </details>`;
}

function standTekst(s) {
  if (s.wachtrij) return `${s.wachtrij} ${s.wachtrij === 1 ? "wijziging" : "wijzigingen"} ${s.verbonden ? "onderweg" : "wachten op verbinding"}`;
  return s.verbonden ? "Alles is bij" : "Wacht op verbinding";
}

function uitnodigBlok(actief) {
  if (!uitnodiging) {
    return kaart("Uitnodigen", `
      ${actief.length < 2 ? alinea("Je bent nog alleen. Stuur je partner een uitnodiging.") : alinea("Nog iemand erbij, of je eigen tweede apparaat.")}
      <button class="knop ${actief.length < 2 ? "knop--primair" : ""} knop--breed" data-nodig-uit>Uitnodiging maken</button>`);
  }
  return kaart("Uitnodigen", `
    ${qrSvg(uitnodiging.link)}
    ${alinea("Laat deze code scannen, of stuur de link. Wie hem opent maakt een account en vraagt toegang. <strong>Jij laat diegene daarna hier toe.</strong>", "margin-top:14px")}
    <div class="knoprij knoprij--gelijk">
      <button class="knop knop--primair" data-deel>Link sturen</button>
      <button class="knop" data-kopieer-link>Link kopiëren</button>
    </div>
    <div class="veld__hint">In de link zit de sleutel van jullie huishouden. Stuur hem alleen naar degene die erbij moet.</div>
    <button class="knop knop--stil knop--breed" data-nodig-klaar style="margin-top:8px">Klaar</button>`);
}

/* Een tijd van de server; net na het schrijven nog even leeg. */
const tijd = t => t?.toMillis?.() || 0;
const dag = t => tijd(t) ? datumNL(new Date(tijd(t)).toISOString().slice(0, 10), { kort: true }) : "vandaag";

function lidKaart(l, s) {
  const ik = l.uid === s.gebruiker?.uid;
  const naam = l.naam || l.email || "Onbekend";
  return `
    <div class="kaart" style="padding:13px" data-lid="${esc(l.uid)}">
      <div style="display:flex;align-items:center;gap:12px">
        <span class="lid__bol" style="background:${kleurVoor(naam)}">${esc(initialen(naam))}</span>
        <span class="lid__midden">
          <span class="lid__naam">${esc(naam)} ${ik ? `<span class="label">jij</span>` : ""}</span>
          <span class="lid__mail">${esc(l.email || "")}</span>
          <span class="lid__labels">
            ${l.status === "actief" ? `<span class="label label--info">${esc(ROLLEN[l.rol]?.label || "—")}</span>` : ""}
            ${l.status === "geweigerd" ? `<span class="label label--fout">geweigerd</span>` : ""}
            ${l.status === "geblokkeerd" ? `<span class="label label--fout">gepauzeerd</span>` : ""}
            ${l.bevestigd ? "" : `<span class="label">e-mail niet bevestigd</span>`}
          </span>
        </span>
      </div>
      <div class="lid__mail" style="margin-top:8px">${l.status === "wacht" ? "Gevraagd op" : "Erbij sinds"} ${esc(dag(l.aangemeld))} · laatst gezien ${esc(dag(l.gezien))}</div>
      ${ik || !s.beheerder ? "" : `
        <div class="lid__acties">
          ${l.status === "actief" ? `
            <button class="knop knop--klein" data-rol="${esc(l.uid)}">Rechten wijzigen</button>
            <button class="knop knop--klein" data-blokkeer="${esc(l.uid)}">Pauzeren</button>` : `
            <button class="knop knop--klein knop--primair" data-toelaten="${esc(l.uid)}">Toelaten</button>`}
          ${l.status === "wacht" ? `<button class="knop knop--klein" data-weiger="${esc(l.uid)}">Weigeren</button>`
            : `<button class="knop knop--klein" data-verwijder="${esc(l.uid)}">Verwijderen</button>`}
        </div>`}
    </div>`;
}

/* ---------------------------------------------------------------
   Koppelen
   --------------------------------------------------------------- */
export function koppel(wortel) {
  /* Het wachtwoord gaat niet door de html, maar mag na een hertekening
     ook niet weg zijn. */
  const ww = wortel.querySelector("#hwoord");
  if (ww) ww.value = velden.wachtwoord;

  wortel.addEventListener("input", e => {
    if (e.target.dataset.veld) velden[e.target.dataset.veld] = e.target.value;
    if (e.target.id === "hcode") code = e.target.value;
  });

  wortel.addEventListener("submit", e => { e.preventDefault(); account(); });

  wortel.addEventListener("click", async e => {
    const op = naam => e.target.closest(`[data-${naam}]`);
    let k;

    if ((k = op("wil"))) { wil = k.dataset.wil; fout = ""; if (!wil) code = ""; if (wil === "erbij" && !velden.email) vorm = "nieuw"; return meld(); }
    if ((k = op("vorm"))) { vorm = k.dataset.vorm; fout = ""; return meld(); }

    if (op("maak")) return doe("maak", async () => {
      await Sync.maakHuishouden();
      wil = ""; uitnodiging = await Sync.uitnodiging();
      melding("Je huishouden staat klaar.", "goed");
    });
    if (op("vraag")) return doe("vraag", vraagAan);
    if (op("opnieuw")) return doe("opnieuw", async () => Sync.vraagToegang((await Sync.uitnodiging()).code));

    if (op("vervang")) {
      return doe("vervang", async () => {
        downloadTekst(`geldzaken-van-voor-het-huishouden-${new Date().toISOString().slice(0, 10)}.json`, alsBackup());
        await Sync.komBinnen("vervang");
        klaarOm();
      });
    }
    if (op("haal")) return doe("haal", async () => { await Sync.komBinnen("vervang"); klaarOm(); });
    if (op("samen")) return doe("samen", async () => { await Sync.komBinnen("samen"); klaarOm(); });

    if (op("nodig-uit")) { uitnodiging = await Sync.uitnodiging(); return meld(); }
    if (op("nodig-klaar")) { uitnodiging = null; return meld(); }
    if (op("deel")) {
      const bericht = { title: "Geldzaken", text: "Doe je mee met ons huishouden in Geldzaken?", url: uitnodiging.link };
      if (!navigator.share) return kopieer(uitnodiging.link, "Link gekopieerd.");
      try { await navigator.share(bericht); } catch { /* afgebroken */ }
      return;
    }
    if (op("kopieer-link")) return kopieer(uitnodiging.link, "Link gekopieerd.");
    if (op("kopieer-code")) return kopieer(toonCode(code), "Code gekopieerd.");
    if (op("toon-code")) return toonMijnCode();

    if (op("gelijk")) return doe("gelijk", async () => {
      const n = await Sync.trekGelijk();
      melding(`${n} onderdelen nagelopen.`, "goed");
    }, true);

    if (op("mail-check")) return doe("mail", async () => {
      melding(await Sync.isBevestigd() ? "Je e-mailadres is bevestigd." : "Nog niet bevestigd. Kijk ook bij je ongewenste mail.",
        Sync.sync.gebruiker?.bevestigd ? "goed" : "fout");
    }, true);
    if (op("mail")) return doe("mail", async () => { await Sync.stuurBevestigingsmail(); melding("Mail verstuurd.", "goed"); }, true);

    if (op("uitloggen")) {
      if (Sync.sync.aan && !await bevestig("Je cijfers blijven op deze telefoon staan. Nieuwe wijzigingen gaan pas naar je huisgenoten als je weer inlogt.",
        { titel: "Uitloggen?", bevestigLabel: "Uitloggen" })) return;
      vorm = "bestaand";
      return doe("uit", () => Sync.uitloggen(), true);
    }
    if (op("wachtwoord")) return wijzigWachtwoord();
    if (op("verlaat")) return verlaat();
    if (op("hef-op")) return hefOp();
    if (op("account-weg")) return accountWeg();
    if (op("los")) {
      if (!await bevestig("Deze telefoon vergeet het huishouden en de code. Bewaar de code eerst als je later terug wilt.",
        { titel: "Losmaken?", bevestigLabel: "Losmaken", gevaar: true })) return;
      return doe("los", () => Sync.maakLos(), true);
    }

    return ledenKnop(op);
  });
}

/* Eén ding tegelijk, met een fout die blijft staan waar je kijkt. */
async function doe(naam, werk, alsMelding = false) {
  if (bezig) return;
  bezig = naam; fout = ""; meld();
  try { await werk(); }
  catch (e) {
    const t = Sync.foutTekst(e);
    spoorBij(`huishouden: ${naam} lukte niet — ${e?.code || e?.message}`);
    if (alsMelding) melding(t, "fout"); else fout = t;
  } finally { bezig = ""; meld(); }
}

function klaarOm() {
  melding("Je kijkt nu naar jullie huishouden.", "goed");
  ga("#/start");
}

async function vraagAan() {
  if (!code.trim()) throw new Error("Plak eerst de code of de link uit je uitnodiging.");
  await Sync.vraagToegang(code);
  wil = ""; code = "";
}

function account() {
  const { naam, email, wachtwoord } = velden;
  return doe("account", async () => {
    if (!email.trim()) throw new Error("Vul je e-mailadres in.");
    if (vorm === "vergeten") {
      await Sync.wachtwoordVergeten(email);
      melding("Kijk in je mail voor de link.", "goed");
      vorm = "bestaand";
      return;
    }
    if (vorm === "nieuw") {
      if (!naam.trim()) throw new Error("Vul je naam in, dan weet je huisgenoot wie je bent.");
      if (wachtwoord.length < 10) throw new Error("Kies een wachtwoord van minstens 10 tekens.");
      await Sync.registreren(email, wachtwoord, naam);
    } else {
      if (!wachtwoord) throw new Error("Vul je wachtwoord in.");
      await Sync.inloggen(email, wachtwoord);
    }
    velden.wachtwoord = "";
    /* Lag er al een code klaar, dan hoef je niet nog een keer te tikken. */
    if (wil === "erbij" && code.trim()) await vraagAan();
  });
}

async function ledenKnop(op) {
  const wie = k => Sync.sync.leden.find(l => l.uid === k);
  const naam = l => l?.naam || l?.email || "Deze persoon";
  const actie = (werk, tekst) => doe("lid", async () => { await werk(); melding(tekst, "goed"); }, true);
  let k;

  if ((k = op("toelaten"))) {
    const l = wie(k.dataset.toelaten);
    const rol = await kiesRol("bewerker", `
      <p class="dialoog__tekst">Is dit echt diegene? Controleer het adres: <strong>${esc(l?.email || "")}</strong>.
      ${l?.bevestigd ? "" : "Het is nog niet bevestigd. Vraag diegene op de link in de mail te tikken, of ga na of het klopt."}</p>`);
    if (rol) return actie(() => Sync.laatToe(l.uid, rol), `${naam(l)} doet mee.`);
    return;
  }
  if ((k = op("rol"))) {
    const l = wie(k.dataset.rol);
    const rol = await kiesRol(l?.rol);
    if (rol && rol !== l.rol) return actie(() => Sync.zetRol(l.uid, rol), "Rechten aangepast.");
    return;
  }
  const vragen = [
    ["weiger", "Weigeren", l => `${naam(l)} krijgt geen toegang.`, l => Sync.weiger(l.uid), "Aanvraag geweigerd."],
    ["blokkeer", "Pauzeren", l => `${naam(l)} krijgt geen nieuwe cijfers meer te zien, tot je de toegang weer aanzet. Wat al op die telefoon staat blijft daar staan.`, l => Sync.blokkeer(l.uid), "Toegang gepauzeerd."],
    ["verwijder", "Verwijderen", l => `${naam(l)} gaat uit het huishouden. Wat al op die telefoon staat blijft daar staan. Met de code kan diegene wel opnieuw toegang vragen.`, l => Sync.verwijderLid(l.uid), "Verwijderd."],
  ];
  for (const [merk, label, vraag, werk, na] of vragen) {
    if (!(k = op(merk))) continue;
    const l = wie(k.dataset[merk]);
    if (l && await bevestig(vraag(l), { titel: `${label}?`, bevestigLabel: label, gevaar: true })) return actie(() => werk(l), na);
    return;
  }
}

function kiesRol(huidig, boven = "") {
  return dialoog({
    titel: "Wat mag diegene?",
    inhoud: `${boven}
      ${Object.entries(ROLLEN).map(([id, r]) => `
        <label class="schakelrij" style="cursor:pointer">
          <span class="schakelrij__tekst">
            <span class="schakelrij__titel">${esc(r.label)}</span>
            <span class="schakelrij__uitleg">${esc(r.uitleg)}</span>
          </span>
          <input type="radio" name="rol" value="${id}" ${huidig === id ? "checked" : ""}
                 style="width:22px;height:22px;flex:none;accent-color:var(--accent)">
        </label>`).join("")}`,
    knoppen: [
      { label: "Annuleren", waarde: null },
      { label: "Bevestigen", soort: "primair", waardeUit: laag => laag.querySelector("input[name=rol]:checked")?.value || undefined },
    ],
  });
}

async function toonMijnCode() {
  const u = await Sync.uitnodiging();
  const keus = await dialoog({
    titel: "De code van je huishouden",
    inhoud: `
      <p class="dialoog__tekst">Bewaar hem veilig en deel hem alleen met wie erbij hoort. Je hebt hem nodig op een nieuwe telefoon.</p>
      <p data-de-code style="font-family:ui-monospace,Menlo,monospace;font-size:1.05rem;text-align:center;line-height:1.7;user-select:all;-webkit-user-select:all">${esc(u.code)}</p>`,
    knoppen: [{ label: "Sluiten", waarde: null }, { label: "Kopiëren", soort: "primair", waarde: "kopieer" }],
  });
  if (keus) kopieer(u.code, "Code gekopieerd.");
}

async function verlaat() {
  const wacht = Sync.sync.status !== "actief";
  if (!await bevestig(wacht
    ? "Je aanvraag wordt ingetrokken. Wat op deze telefoon staat blijft staan."
    : "Je krijgt geen wijzigingen van je huisgenoten meer. Wat er nu staat blijft als eigen kopie op deze telefoon.",
    { titel: wacht ? "Aanvraag intrekken?" : "Huishouden verlaten?", bevestigLabel: wacht ? "Intrekken" : "Verlaten", gevaar: true })) return;
  return doe("verlaat", async () => { await Sync.verlaat(); melding("Gedaan.", "goed"); }, true);
}

async function hefOp() {
  const samen = !Sync.alleen();
  if (!await bevestig(`Alles van dit huishouden wordt uit de database gewist${samen ? ", voor iedereen" : ""}. Op elke telefoon blijft een eigen kopie staan, maar jullie zien elkaars wijzigingen niet meer.`,
    { titel: "Huishouden opheffen?", bevestigLabel: "Opheffen", gevaar: true })) return;
  return doe("hefop", async () => { await Sync.hefOp(); melding("Het huishouden is opgeheven.", "goed"); }, true);
}

async function accountWeg() {
  const s = Sync.sync;
  const ww = await vraagWoord("Account verwijderen?", `
    <p class="dialoog__tekst">Je account, je naam en je e-mailadres worden gewist${!s.aan ? ""
      : s.beheerder && Sync.alleen() ? ", en het huishouden ook, want je bent de enige" : " en je gaat uit het huishouden"}.
      Wat op deze telefoon staat blijft staan.</p>`, "Verwijderen", "gevaar");
  if (!ww) return;
  return doe("accountweg", async () => { await Sync.verwijderAccount(ww.nu); melding("Je account is verwijderd.", "goed"); }, true);
}

async function wijzigWachtwoord() {
  const ww = await vraagWoord("Wachtwoord wijzigen", "", "Wijzigen", "primair", true);
  if (!ww) return;
  return doe("wachtwoord", async () => { await Sync.wijzigWachtwoord(ww.nu, ww.nieuw); melding("Wachtwoord gewijzigd.", "goed"); }, true);
}

function vraagWoord(titelTekst, boven, label, soort, metNieuw = false) {
  return dialoog({
    titel: titelTekst,
    inhoud: `${boven}
      <div class="veld"><label for="wnu">Je huidige wachtwoord</label>
        <input type="password" id="wnu" autocomplete="current-password"></div>
      ${metNieuw ? `<div class="veld"><label for="wnieuw">Nieuw wachtwoord</label>
        <input type="password" id="wnieuw" autocomplete="new-password"><div class="veld__hint">Minstens 10 tekens.</div></div>` : ""}`,
    knoppen: [
      { label: "Annuleren", waarde: null },
      { label, soort, waardeUit: laag => {
        const nu = laag.querySelector("#wnu").value, nieuw = laag.querySelector("#wnieuw")?.value || "";
        if (!nu || (metNieuw && nieuw.length < 10)) { melding(metNieuw ? "Vul allebei in; het nieuwe wachtwoord is minstens 10 tekens." : "Vul je wachtwoord in.", "fout"); return undefined; }
        return { nu, nieuw };
      } },
    ],
  });
}

async function kopieer(tekst, na) {
  try { await navigator.clipboard.writeText(tekst); melding(na, "goed"); }
  catch { await dialoog({ titel: "Kopieer dit", inhoud: `<p style="word-break:break-all;user-select:all;-webkit-user-select:all">${esc(tekst)}</p>` }); }
}
