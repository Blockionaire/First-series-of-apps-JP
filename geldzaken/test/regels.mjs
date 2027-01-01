/* =====================================================================
   GELDZAKEN — de toegangsregels, tegen de echte emulator van Firebase
   =====================================================================
   Praat rechtstreeks met de database, zoals iemand zou doen die de app
   omzeilt. Wat hier geweigerd wordt, wordt dus door de regels geweigerd
   en niet door een knop die er toevallig niet staat.

   Draaien, met Java en Node, vanuit deze map (geldzaken/):
     npx firebase-tools emulators:start --project demo-geldzaken --only firestore
     node test/regels.mjs
   ===================================================================== */
import { readFileSync } from "node:fs";
let goed = 0, mis = 0;
const check = (n, ok, e = "") => ok ? (goed++, console.log(`  ok   ${n}`)) : (mis++, console.log(`  MIS  ${n} — ${e}`));

const PROJECT = "demo-regels";
const BASIS = process.env.FIRESTORE || "http://127.0.0.1:8080";
const DB = `projects/${PROJECT}/databases/(default)/documents`;
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");

function wie(uid, email = `${uid}@x.test`, email_verified = true) {
  const nu = Math.floor(Date.now() / 1000);
  return { uid, email, kop: "Bearer " + b64({ alg: "none", typ: "JWT" }) + "." + b64({
    iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, iat: nu, exp: nu + 3600,
    sub: uid, user_id: uid, ...(email ? { email, email_verified } : {}), firebase: { sign_in_provider: "password", identities: {} },
  }) + "." };
}
const roep = async (w, pad, opties = {}) => {
  const r = await fetch(`${BASIS}/v1/${pad}`, { ...opties,
    headers: { "Content-Type": "application/json", ...(w ? { Authorization: w.kop } : {}) } });
  if (![200, 403, 404].includes(r.status)) console.log("     onverwacht:", r.status, (await r.text()).slice(0, 300));
  return r.status;
};
const waarde = v => v === null ? { nullValue: null } : typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v }
  : typeof v === "number" ? { integerValue: String(v) } : v instanceof Uint8Array ? { bytesValue: Buffer.from(v).toString("base64") }
  : { timestampValue: v.toISOString() };
const NU = Symbol("nu");
/* alleen: welke velden er veranderen; zonder is het een heel document. */
const zet = (pad, velden, alleen) => ({
  update: { name: `${DB}/${pad}`, fields: Object.fromEntries(Object.entries(velden).filter(([, v]) => v !== NU).map(([k, v]) => [k, waarde(v)])) },
  ...(alleen ? { updateMask: { fieldPaths: Object.keys(velden).filter(k => velden[k] !== NU) }, currentDocument: { exists: true } } : {}),
  updateTransforms: Object.keys(velden).filter(k => velden[k] === NU).map(k => ({ fieldPath: k, setToServerValue: "REQUEST_TIME" })),
});
const weg = pad => ({ delete: `${DB}/${pad}` });
const doe = (w, ...writes) => roep(w, `${DB}:commit`, { method: "POST", body: JSON.stringify({ writes }) });
const lees = (w, pad) => roep(w, `${DB}/${pad}`);
const mag = async (n, belofte) => { const s = await belofte; check(n, s === 200, s); };
const nee = async (n, belofte) => { const s = await belofte; check("geweigerd: " + n, s === 403, s); };

const regels = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
const gezet = await fetch(`${BASIS}/emulator/v1/projects/${PROJECT}:securityRules`, {
  method: "PUT", body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content: regels }] } }) });
const antwoord = await gezet.text();
check("de regels zijn geldig", gezet.ok && !/"severity": *"ERROR"/.test(antwoord), antwoord.slice(0, 500));
await fetch(`${BASIS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });

const H = "A".repeat(22), H2 = "B".repeat(22), V = "v".repeat(22);
const jan = wie("jan"), els = wie("els"), kees = wie("kees"), zus = wie("zus", "zus@x.test", false), vreemd = wie("vreemd");
const lid = (w, extra = {}) => ({ email: w.email, bevestigd: true, naam: w.uid, gezien: NU, aangemeld: NU, status: "wacht", rol: "kijker", ...extra });
const baas = { status: "actief", rol: "beheerder" };
const inhoud = (extra = {}) => ({ d: new Uint8Array([1, 2, 3]), g: NU, ...extra });
const h = `huishoudens/${H}`;

console.log("oprichten");
await nee("huishouden zonder lid", doe(jan, zet(h, { gemaakt: NU })));
await nee("lid van iets dat niet bestaat", doe(jan, zet(`${h}/leden/jan`, lid(jan, baas))));
await nee("aanvraag bij iets dat niet bestaat", doe(jan, zet(`${h}/leden/jan`, lid(jan))));
await nee("korte id", doe(jan, zet("huishoudens/kort", { gemaakt: NU }), zet("huishoudens/kort/leden/jan", lid(jan, baas))));
await nee("niet ingelogd", doe(null, zet(h, { gemaakt: NU }), zet(`${h}/leden/jan`, lid(jan, baas))));
await nee("zonder e-mail", doe(wie("anoniem", null), zet(h, { gemaakt: NU }), zet(`${h}/leden/anoniem`, lid({ uid: "anoniem", email: "a@x.test" }, baas))));
await mag("oprichten in één stap", doe(jan, zet(h, { gemaakt: NU }), zet(`${h}/leden/jan`, lid(jan, baas)), zet("gebruikers/jan", { hid: H })));
await nee("iemand richt het nog eens op", doe(vreemd, zet(h, { gemaakt: NU }), zet(`${h}/leden/vreemd`, lid(vreemd, baas))));
await mag("inhoud schrijven", doe(jan, zet(`${h}/gegevens/${V}`, inhoud())));

console.log("erbij komen");
await nee("meteen actief", doe(els, zet(`${h}/leden/els`, lid(els, { status: "actief" }))));
await nee("meteen beheerder in de wacht", doe(els, zet(`${h}/leden/els`, lid(els, { rol: "beheerder" }))));
await nee("andermans adres opgeven", doe(els, zet(`${h}/leden/els`, lid(els, { email: "jan@x.test" }))));
await nee("onbevestigd adres als bevestigd", doe(zus, zet(`${h}/leden/zus`, lid(zus))));
await nee("namens een ander aanmelden", doe(els, zet(`${h}/leden/kees`, lid(kees))));
await nee("extra velden", doe(els, zet(`${h}/leden/els`, { ...lid(els), extra: "x" })));
await nee("naam van 61 tekens", doe(els, zet(`${h}/leden/els`, lid(els, { naam: "x".repeat(61) }))));
await mag("netjes vragen", doe(els, zet(`${h}/leden/els`, lid(els))));
await mag("onbevestigd, en dat erbij", doe(zus, zet(`${h}/leden/zus`, lid(zus, { bevestigd: false }))));

for (const [naam, w] of [["buitenstaander", vreemd], ["wachtende", els], ["niet-ingelogde", null]]) {
  console.log(naam);
  await nee("inhoud lijst", lees(w, `${h}/gegevens`));
  await nee("inhoud stuk", lees(w, `${h}/gegevens/${V}`));
  await nee("ledenlijst", lees(w, `${h}/leden`));
  await nee("huishouden", lees(w, h));
  await nee("lijst van huishoudens", lees(w, "huishoudens"));
  await nee("wie waar bij hoort", lees(w, "gebruikers/jan"));
  await nee("schrijven", doe(w, zet(`${h}/gegevens/${"w".repeat(22)}`, inhoud())));
  await nee("wissen", doe(w, weg(`${h}/gegevens/${V}`)));
  await nee("huishouden wissen", doe(w, weg(h)));
}
await mag("wachtende ziet zichzelf", lees(els, `${h}/leden/els`));
await nee("zichzelf toelaten", doe(els, zet(`${h}/leden/els`, { status: "actief" }, true)));

console.log("rollen");
await nee("toelaten met een onzinrol", doe(jan, zet(`${h}/leden/els`, { status: "actief", rol: "koning" }, true)));
await nee("naam van een ander wijzigen", doe(jan, zet(`${h}/leden/els`, { naam: "Iemand" }, true)));
await mag("toelaten als kijker", doe(jan, zet(`${h}/leden/els`, { status: "actief", rol: "kijker" }, true)));
await mag("kijker leest", lees(els, `${h}/gegevens`));
await nee("kijker schrijft", doe(els, zet(`${h}/gegevens/${V}`, inhoud())));
await nee("kijker maakt zich bewerker", doe(els, zet(`${h}/leden/els`, { rol: "bewerker" }, true)));
await mag("eigen naam en tijd", doe(els, zet(`${h}/leden/els`, { email: els.email, bevestigd: true, naam: "Els", gezien: NU }, true)));
await mag("bewerker maken", doe(jan, zet(`${h}/leden/els`, { rol: "bewerker" }, true)));
await mag("bewerker schrijft", doe(els, zet(`${h}/gegevens/${V}`, inhoud())));
await nee("bewerker laat iemand toe", doe(els, zet(`${h}/leden/zus`, { status: "actief" }, true)));
await nee("bewerker haalt beheerder weg", doe(els, weg(`${h}/leden/jan`)));
await nee("bewerker wist inhoud hard", doe(els, weg(`${h}/gegevens/${V}`)));
await nee("bewerker heft op", doe(els, weg(h)));
await nee("beheerder wijzigt zijn eigen rol", doe(jan, zet(`${h}/leden/jan`, { rol: "kijker" }, true)));

console.log("inhoud");
await nee("leesbare tekst", doe(jan, zet(`${h}/gegevens/${V}`, inhoud({ d: "gewoon tekst" }))));
await nee("extra veld", doe(jan, zet(`${h}/gegevens/${V}`, { ...inhoud(), naam: "x" })));
await nee("zelfbedachte tijd", doe(jan, zet(`${h}/gegevens/${V}`, inhoud({ g: new Date(2000, 1, 1) }))));
await nee("te groot", doe(jan, zet(`${h}/gegevens/${V}`, inhoud({ d: new Uint8Array(200001) }))));
await nee("rare naam", doe(jan, zet(`${h}/gegevens/kort`, inhoud())));
await mag("300 tegelijk", doe(els, ...Array.from({ length: 300 }, (_, i) => zet(`${h}/gegevens/${String(i).padStart(22, "0")}`, inhoud()))));

console.log("twee huishoudens naast elkaar");
const h2 = `huishoudens/${H2}`;
await mag("vreemd richt een eigen op", doe(vreemd, zet(h2, { gemaakt: NU }), zet(`${h2}/leden/vreemd`, lid(vreemd, baas))));
await nee("beheerder van het ene leest het andere", lees(vreemd, `${h}/gegevens`));
await nee("en laat zichzelf er niet bij", doe(vreemd, zet(`${h}/leden/vreemd`, lid(vreemd, baas))));
await nee("en andersom", lees(jan, `${h2}/gegevens`));

console.log("weggaan en eruit gaan");
await mag("pauzeren", doe(jan, zet(`${h}/leden/els`, { status: "geblokkeerd" }, true)));
await nee("gepauzeerd leest", lees(els, `${h}/gegevens`));
await nee("gepauzeerd wist zijn pauze", doe(els, weg(`${h}/leden/els`)));
await mag("weigeren", doe(jan, zet(`${h}/leden/zus`, { status: "geweigerd" }, true)));
await nee("geweigerd vraagt opnieuw", doe(zus, zet(`${h}/leden/zus`, lid(zus, { bevestigd: false }))));
await mag("verwijderen", doe(jan, weg(`${h}/leden/els`)));
await nee("verwijderd leest", lees(els, `${h}/gegevens`));
await mag("opheffen", doe(jan, weg(`${h}/leden/zus`), weg(`${h}/leden/jan`), weg(h), weg("gebruikers/jan")));
await nee("daarna nog lezen", lees(jan, `${h}/gegevens`));
console.log(`\n${goed} goed, ${mis} mis`); process.exit(mis ? 1 : 0);
