/* =====================================================================
   GELDZAKEN — geld dat tussen je eigen rekeningen gaat
   =====================================================================
   Je bank kent maar twee richtingen: er gaat iets af, of er komt iets
   bij. Zet je 200 euro van je betaalrekening op je spaarrekening, dan
   zie je dat op de ene rekening als afschrijving en op de andere als
   bijschrijving.

   Las de app dat letterlijk over, dan stond er een uitgave van 200 en
   een inkomst van 200 — terwijl je niets uitgaf en niets verdiende, en
   juist spaarde. Je inkomen leek groter dan je salaris, je uitgaven
   hoger dan ze waren, en wat je spaarde was nergens te zien. Precies
   het omgekeerde van waar de app voor is.

   Wat het oplost is de IBAN van de tegenpartij, die je bank bij elke
   boeking meegeeft. Is dat een rekening van jezelf, dan is het geen
   inkomst of uitgave maar geld dat verhuist:

     naar een spaar- of beleggingsrekening  → sparen
     van een spaar- of beleggingsrekening   → opname
     tussen twee gewone rekeningen          → overboeking

   Volg je beide rekeningen, dan komt dezelfde verhuizing twee keer
   binnen: eenmaal als afschrijving, eenmaal als bijschrijving. Die
   worden hier één boeking. Zonder dat zou het saldo van allebei de
   rekeningen dubbel verschuiven.

   Dit bestand rekent alleen. Het schrijft niets weg en raakt het scherm
   niet aan, zodat het los te toetsen is.
   ===================================================================== */

export const VERHUIZINGEN = ["overboeking", "sparen", "opname"];

/* Spaar- en beleggingsrekeningen: geld dat daarheen gaat is gespaard. */
const OPZIJ = new Set(["spaar", "beleggen"]);

export const kaalIban = s => String(s || "").replace(/\s+/g, "").toUpperCase();

/* Welke IBAN's zijn van jou, en bij welke rekening in je boekhouding
   horen ze? Uit je rekeningen zelf, en uit de bankrekeningen die je
   volgt — een gevolgde rekening telt als van jou, ook als je er in je
   boekhouding nog geen IBAN bij hebt ingevuld. */
export function eigenRekeningen(rekeningen = [], gevolgd = []) {
  const kaart = new Map();
  for (const r of rekeningen) {
    const k = kaalIban(r.iban);
    if (k.length >= 8) kaart.set(k, r.id);
  }
  for (const g of gevolgd) {
    const k = kaalIban(g.iban);
    if (k.length >= 8 && g.appRekening && !kaart.has(k)) kaart.set(k, g.appRekening);
  }
  return kaart;
}

/* Wat voor verhuizing is het, gezien de soort van de twee rekeningen? */
export function soortVerhuizing(van, naar, rekeningen = []) {
  const soortVan = rekeningen.find(r => r.id === van)?.soort;
  const soortNaar = rekeningen.find(r => r.id === naar)?.soort;
  const vanOpzij = OPZIJ.has(soortVan);
  const naarOpzij = OPZIJ.has(soortNaar);
  if (naarOpzij && !vanOpzij) return "sparen";
  if (vanOpzij && !naarOpzij) return "opname";
  return "overboeking";
}

/* Hoe ver twee datums uit elkaar mogen liggen om dezelfde verhuizing te
   zijn. Een bank boekt de twee kanten niet altijd op dezelfde dag, en
   een weekend ertussen maakt het makkelijk drie. */
const DAGEN_SPELING = 3;

const dagenTussen = (a, b) =>
  Math.abs((Date.parse(a) - Date.parse(b)) / 86400_000);

/* ---------------------------------------------------------------
   Herkennen in een ronde van je bank
   ---------------------------------------------------------------
   Krijgt rijen zoals de dienst ze geeft, met `appRekening` (de rekening
   in je boekhouding waar deze bankrekening op uitkomt) en `iban` (die
   van de tegenpartij). Geeft dezelfde rijen terug, met daarbij:

     verhuizing: { van, naar, soort }   als het tussen jezelf is
     spiegel: true                       als het de andere kant is van
                                         een verhuizing die er al staat

   Van een spiegel wordt geen tweede boeking gemaakt.
   --------------------------------------------------------------- */
export function herkenVerhuizingen(rijen, { rekeningen = [], gevolgd = [] } = {}) {
  const eigen = eigenRekeningen(rekeningen, gevolgd);

  const uit = rijen.map(r => {
    const hier = r.appRekening;
    const daar = eigen.get(kaalIban(r.iban));
    if (!hier || !daar || hier === daar) return { ...r };

    /* Altijd van → naar, welke kant we ook binnenkregen. */
    const af = r.soort !== "inkomst";
    const van = af ? hier : daar;
    const naar = af ? daar : hier;
    return {
      ...r,
      verhuizing: { van, naar, soort: soortVerhuizing(van, naar, rekeningen) },
    };
  });

  /* Twee kanten van één verhuizing aan elkaar knopen. De afschrijving
     wint: die vertelt het verhaal vanaf waar het geld vandaan kwam. */
  const gebruikt = new Set();
  for (let i = 0; i < uit.length; i++) {
    const a = uit[i];
    if (!a.verhuizing || a.soort === "inkomst" || gebruikt.has(i)) continue;
    for (let j = 0; j < uit.length; j++) {
      const b = uit[j];
      if (i === j || gebruikt.has(j) || !b.verhuizing || b.soort !== "inkomst") continue;
      if (b.verhuizing.van !== a.verhuizing.van || b.verhuizing.naar !== a.verhuizing.naar) continue;
      if (Math.abs((Number(a.bedrag) || 0) - (Number(b.bedrag) || 0)) >= 0.005) continue;
      if (dagenTussen(a.datum, b.datum) > DAGEN_SPELING) continue;
      gebruikt.add(i); gebruikt.add(j);
      b.spiegel = true;
      a.spiegelRef = b.ref || "";
      break;
    }
  }
  return uit;
}

/* ---------------------------------------------------------------
   Staat deze verhuizing er al?
   ---------------------------------------------------------------
   De andere kant kan in een eerdere ronde al zijn toegevoegd: vorige
   week kwam de afschrijving binnen, vandaag de bijschrijving. Die
   hebben elk hun eigen kenmerk van de bank, dus daarop herken je ze
   niet. Wel op: dezelfde twee rekeningen, hetzelfde bedrag, bijna
   dezelfde dag.
   --------------------------------------------------------------- */
export function verhuizingBestaatAl(t, bestaande = []) {
  if (!VERHUIZINGEN.includes(t.soort)) return false;
  return bestaande.some(b =>
    VERHUIZINGEN.includes(b.soort)
    && b.rekening === t.rekening
    && b.naarRekening === t.naarRekening
    && Math.abs((Number(b.bedrag) || 0) - (Number(t.bedrag) || 0)) < 0.005
    && dagenTussen(b.datum, t.datum) <= DAGEN_SPELING);
}

/* ---------------------------------------------------------------
   Wat er al verkeerd in staat
   ---------------------------------------------------------------
   Boekingen van vóór deze herkenning: een uitgave op de ene eigen
   rekening en een inkomst van hetzelfde bedrag op een andere, binnen
   een paar dagen. Dat is vrijwel altijd geld dat verhuisde. We geven
   ze als voorstel terug — wat ermee gebeurt beslis jij.
   --------------------------------------------------------------- */
export function vermoedelijkeVerhuizingen(transacties = [], rekeningen = [], gevolgd = []) {
  const eigen = new Set(rekeningen.map(r => r.id));
  const eigenIbans = eigenRekeningen(rekeningen, gevolgd);

  /* Weten we de tegenpartij, en is dat iemand anders dan jijzelf, dan is
     het geen verhuizing — hoe mooi bedrag en datum ook passen. En wat je
     eerder al afwees, vragen we niet opnieuw. */
  const kanVerhuizen = t =>
    eigen.has(t.rekening)
    && !t.geenVerhuizing
    && (kaalIban(t.tegenIban).length < 8 || eigenIbans.has(kaalIban(t.tegenIban)));

  const af = transacties.filter(t => t.soort === "uitgave" && kanVerhuizen(t));
  const bij = transacties.filter(t => t.soort === "inkomst" && kanVerhuizen(t));

  const paren = [];
  const gebruikt = new Set();
  for (const a of af) {
    const b = bij.find(x =>
      !gebruikt.has(x.id)
      && x.rekening !== a.rekening
      && Math.abs((Number(x.bedrag) || 0) - (Number(a.bedrag) || 0)) < 0.005
      && dagenTussen(x.datum, a.datum) <= DAGEN_SPELING);
    if (!b) continue;
    gebruikt.add(b.id);
    paren.push({
      af: a, bij: b,
      van: a.rekening, naar: b.rekening,
      soort: soortVerhuizing(a.rekening, b.rekening, rekeningen),
      bedrag: Number(a.bedrag) || 0,
    });
  }
  return paren;
}

/* Van zo'n paar één boeking maken. De afschrijving blijft, met alles wat
   erbij hoorde; de bijschrijving gaat weg, maar haar kenmerk van de bank
   gaat mee — anders kwam ze bij de volgende ronde gewoon weer binnen. */
export function voegSamen(paar) {
  return {
    ...paar.af,
    soort: paar.soort,
    rekening: paar.van,
    naarRekening: paar.naar,
    categorie: "",
    potje: "",
    spiegelRef: paar.bij.bankRef || paar.af.spiegelRef || "",
  };
}
