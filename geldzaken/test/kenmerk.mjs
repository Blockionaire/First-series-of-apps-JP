/* =====================================================================
   GELDZAKEN — de dienst geeft het kenmerk van de app terug
   =====================================================================
   Het kenmerk dat de app bij het koppelen meestuurt gaat ondertekend
   mee in de `state` naar de bank, en komt bij de terugkomst weer mee in
   het anker. Aan de state valt niet te morrelen, en wat er binnenkomt
   wordt gecontroleerd voordat het ergens in belandt.

   Draaien:  node test/kenmerk.mjs   (vanuit de map geldzaken)
   ===================================================================== */

import worker from "../bank/worker.js";
import { generateKeyPairSync } from "node:crypto";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const HERKOMST = "https://blockionaire.github.io";
const APP = HERKOMST + "/First-series-of-apps-JP/geldzaken/";
const omgeving = {
  EB_APP_ID: "proef", EB_SLEUTEL: privateKey.export({ type: "pkcs8", format: "pem" }),
  GELDZAKEN_WOORD: "Xq7vTz9mKp2wRb4nHs8dLc6f", HERKOMST,
};

let goed = 0, mis = 0;
const check = (n, ok, e = "") => ok ? (goed++, console.log(`  ok   ${n}`)) : (mis++, console.log(`  MIS  ${n} — ${e}`));

let laatsteAuth = null;
globalThis.fetch = async (u, o) => {
  const url = String(u);
  if (url.endsWith("/auth")) { laatsteAuth = JSON.parse(o.body); return Response.json({ url: "https://bank.test/inloggen" }); }
  if (url.includes("/aspsps")) return Response.json({ aspsps: [] });
  return Response.json({});
};

const koppel = lijf => worker.fetch(new Request("https://dienst.test/koppel", {
  method: "POST",
  headers: { Origin: HERKOMST, Authorization: `Bearer ${omgeving.GELDZAKEN_WOORD}`, "Content-Type": "application/json" },
  body: JSON.stringify(lijf),
}), omgeving);

const klaar = query => worker.fetch(new Request(`https://dienst.test/klaar?${query}`), omgeving);

const NONCE = "AbCdEfGhIjKlMnOpQrStUvWx12";

console.log("\nHeen en terug:");
let antw = await koppel({ bank: "Rabobank", land: "NL", terug: APP, nonce: NONCE });
check("koppelen start", antw.status === 200, String(antw.status));
const state = laatsteAuth?.state;
antw = await klaar(`code=bankcode-1&state=${encodeURIComponent(state)}`);
const naar = antw.headers.get("Location") || "";
check("terug naar de app", naar.startsWith(APP + "#bankcode=bankcode-1"), naar);
check("met het kenmerk erbij", naar.endsWith(`&n=${NONCE}`), naar);

console.log("\nZonder of met een vreemd kenmerk:");
await koppel({ bank: "Rabobank", land: "NL", terug: APP });
antw = await klaar(`code=x&state=${encodeURIComponent(laatsteAuth.state)}`);
check("geen kenmerk: geen &n", !/&n=/.test(antw.headers.get("Location") || ""), antw.headers.get("Location"));
await koppel({ bank: "Rabobank", land: "NL", terug: APP, nonce: "<script>&n=evil" });
antw = await klaar(`code=x&state=${encodeURIComponent(laatsteAuth.state)}`);
check("een raar kenmerk gaat er niet in", !/evil|script/.test(antw.headers.get("Location") || ""), antw.headers.get("Location"));

console.log("\nAan de state valt niet te morrelen:");
const [lading, zegel] = state.split(".");
const vervalst = Buffer.from(JSON.stringify({ t: "https://aanvaller.test/", n: NONCE, v: Date.now() + 600000 }))
  .toString("base64url");
antw = await klaar(`code=x&state=${encodeURIComponent(vervalst + "." + zegel)}`);
check("andere bestemming met oud zegel: geweigerd", antw.status === 403, String(antw.status));
antw = await klaar(`code=x&state=${encodeURIComponent(lading + "." + zegel.slice(0, -2) + "AA")}`);
check("aangepast zegel: geweigerd", antw.status === 403, String(antw.status));
antw = await klaar(`code=x`);
check("geen state: geweigerd", antw.status === 400, String(antw.status));

console.log("\nWat binnenkomt wordt gecontroleerd:");
antw = await koppel({ bank: "Rabobank", land: "N L&x=1", terug: APP, nonce: NONCE });
check("een vreemd land: geweigerd", antw.status === 400, String(antw.status));
antw = await koppel({ bank: "Rabobank", land: "NL", terug: "https://aanvaller.test/", nonce: NONCE });
check("een terugadres buiten HERKOMST: geweigerd", antw.status === 403, String(antw.status));
antw = await koppel({ bank: "x".repeat(500), land: "NL", terug: APP });
check("een absurd lange banknaam: geweigerd", antw.status === 400, String(antw.status));
antw = await worker.fetch(new Request("https://dienst.test/sessie", {
  method: "POST",
  headers: { Origin: HERKOMST, Authorization: `Bearer ${omgeving.GELDZAKEN_WOORD}`, "Content-Type": "application/json" },
  body: JSON.stringify({ code: "c".repeat(5000) }),
}), omgeving);
check("een absurd lange code: geweigerd", antw.status === 400, String(antw.status));

console.log("\nZonder woord kom je nergens:");
for (const pad of ["/status", "/rekeningen", "/transacties", "/saldo", "/sessie", "/koppel", "/loskoppelen", "/vraag", "/banken"]) {
  const r = await worker.fetch(new Request("https://dienst.test" + pad, {
    method: pad === "/status" || pad === "/banken" ? "GET" : "POST",
    headers: { Origin: HERKOMST, Authorization: "Bearer fout-woord", "Content-Type": "application/json" },
    body: pad === "/status" || pad === "/banken" ? undefined : "{}",
  }), omgeving);
  check(`${pad}: 401`, r.status === 401, String(r.status));
}
const vreemd = await worker.fetch(new Request("https://dienst.test/status", {
  headers: { Origin: "https://aanvaller.test", Authorization: `Bearer ${omgeving.GELDZAKEN_WOORD}` },
}), omgeving);
check("vanaf een vreemde site, mét woord: 403", vreemd.status === 403, String(vreemd.status));

console.log(`\n${goed} goed, ${mis} mis`);
process.exit(mis ? 1 : 0);
