/* =====================================================================
   GELDZAKEN — de kluis
   =====================================================================
   Een gedeeld huishouden staat in een database die iemand beheert. Die
   iemand hoort je cijfers niet te kunnen lezen. Dus gaat alles hier op
   je telefoon op slot voor het weggaat, en pas op de telefoon van een
   huisgenoot weer open.

   Alles begint bij één geheim van 128 willekeurige bits: de
   huishoudcode. Daaruit leiden we drie dingen af, die je niet naar
   elkaar of naar de code terug kunt rekenen:

     id       waar het huishouden in de database staat
     sleutel  waarmee de inhoud op slot gaat (AES-GCM, 256 bits)
     namen    waarmee het nummer van een boeking onherkenbaar wordt

   De code zelf gaat nooit naar de database. Je geeft hem door met de
   uitnodiging; in een link staat hij achter het hekje, en dat deel
   stuurt een browser nergens heen. Ook dán ben je er nog niet: de
   beheerder moet je toelaten voor je iets te zien krijgt.
   ===================================================================== */

const tekst = new TextEncoder();
const lees = new TextDecoder();

/* Zonder I, L, O en U: wat op papier op elkaar lijkt doet niet mee. */
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const BYTES = 16;
const CONTROLE_BITS = 12;
export const CODE_LENGTE = (BYTES * 8 + CONTROLE_BITS) / 5;      // 28

const hash = async b => new Uint8Array(await crypto.subtle.digest("SHA-256", b));

export function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/* ---------------------------------------------------------------
   De code: 28 tekens die je desnoods kunt overtikken
   ---------------------------------------------------------------
   De laatste paar bits zijn een controle. Daarmee zegt de app "die code
   klopt niet" bij een tikfout, in plaats van je eindeloos te laten
   wachten bij een huishouden dat niet bestaat.
   --------------------------------------------------------------- */
export const nieuwGeheim = () => crypto.getRandomValues(new Uint8Array(BYTES));

export async function alsCode(geheim) {
  const controle = await hash(geheim);
  let bits = [...geheim, controle[0], controle[1]].map(b => b.toString(2).padStart(8, "0")).join("");
  bits = bits.slice(0, CODE_LENGTE * 5);
  let uit = "";
  for (let i = 0; i < bits.length; i += 5) uit += LETTERS[parseInt(bits.slice(i, i + 5), 2)];
  return uit.match(/.{4}/g).join("-");
}

/* Neemt een code, of de hele uitnodigingslink. Geeft null als het geen
   geldige code is. */
export async function vanCode(invoer) {
  let s = String(invoer || "").trim();
  const inLink = /uitnodiging\/([^\s/?#]+)/i.exec(s);
  if (inLink) { try { s = decodeURIComponent(inLink[1]); } catch { return null; } }
  s = s.toUpperCase().replace(/[\s\-–—.]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (s.length !== CODE_LENGTE || [...s].some(t => !LETTERS.includes(t))) return null;

  const bits = [...s].map(t => LETTERS.indexOf(t).toString(2).padStart(5, "0")).join("");
  const geheim = new Uint8Array(BYTES);
  for (let i = 0; i < BYTES; i++) geheim[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return (await alsCode(geheim)).replace(/-/g, "") === s ? geheim : null;
}

/* ---------------------------------------------------------------
   Openen
   --------------------------------------------------------------- */
export async function openKluis(geheim) {
  const basis = await crypto.subtle.importKey("raw", geheim, "HKDF", false, ["deriveBits", "deriveKey"]);
  const recept = doel => ({
    name: "HKDF", hash: "SHA-256",
    salt: tekst.encode("geldzaken-huishouden-v1"), info: tekst.encode(doel),
  });

  const id = b64url(new Uint8Array(await crypto.subtle.deriveBits(recept("id"), basis, 128)));
  const sleutel = await crypto.subtle.deriveKey(recept("sleutel"), basis,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const namen = await crypto.subtle.deriveKey(recept("namen"), basis,
    { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]);

  /* Waar iets hoort te staan zit in het slot verwerkt. Verplaatst
     iemand in de database de inhoud van het ene vakje naar het andere,
     dan gaat het niet meer open. */
  const plek = vak => tekst.encode(`v1|${id}|${vak}`);

  return {
    id,

    /* Het vakje van een record: voor wie de sleutel niet heeft een
       betekenisloze reeks tekens. */
    async vak(collectie, recordId) {
      const m = await crypto.subtle.sign("HMAC", namen, tekst.encode(`${collectie}/${recordId}`));
      return b64url(new Uint8Array(m).slice(0, 16));
    },

    /* Elke keer een vers startgetal: dat is waar AES-GCM op leunt. */
    async opSlot(vak, inhoud) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const dicht = new Uint8Array(await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: plek(vak) }, sleutel,
        tekst.encode(JSON.stringify(inhoud))));
      const uit = new Uint8Array(12 + dicht.length);
      uit.set(iv); uit.set(dicht, 12);
      return uit;
    },

    async vanSlot(vak, bytes) {
      const open = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: plek(vak) },
        sleutel, bytes.slice(12));
      return JSON.parse(lees.decode(open));
    },
  };
}
