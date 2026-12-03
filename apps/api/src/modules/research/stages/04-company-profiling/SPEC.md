# 04 — Company Profiling · spec v1

Būsena: juodraštis peržiūrai · 2026-11-23
Įėjimas: `03.2-assessment-result-*.json` (arba `03.2-result25.json` bandymui)
Išėjimas: vienas `CompanyProfile` kiekvienam įėjimo domenui

---

## 1. Paskirtis ir ribos

04 paima 03 rezultatą ir kiekvienam domenui atsako į keturis klausimus:
kas parduoda, ką parduoda, ar konkretų pasiūlymą galima įsigyti tikslinėje
rinkoje ir kaip su pardavėju susisiekti. Jei paskelbta tikslaus produkto kaina,
ją išsaugome.

**04 nepervertina a | b.** 03 verdiktai galutiniai ir tik paveldimi. 04 taip pat
neprideda naujų pasiūlymų ir nenumeta nė vieno 03 pasiūlymo — net jei dėl
konteksto biudžeto jo ištraukos į promptą nepateko.

04 **nesprendžia** rinkos „iš akies": modelis pateikia įrodymus su kryptimi ir
apimtimi, o galutinį `market.status` apskaičiuoja kodas (ta pati filosofija kaip
03 `deriveVerdict`).

Į v1 neįeina: įmonės registrų papildymas, domenų deduplikacija, žmonių vardai,
el. pašto validacija, „susidomėjimo" modulio integracija.

---

## 2. Kontraktas

```ts
profile(
  data: PageAssessmentResult,
  onStage?: (stage: string) => Promise<void>,
  options?: { precomputed?: ReadonlyMap<string, CompanyProfile> },
): Promise<CompanyProfilingResult>

type CompanyProfilingResult = {
  promptVersion: string;
  createdAt: string;
  targetCountry: string;
  product: PageAssessmentResult['product'];
  domains: CompanyProfile[];       // vienas įrašas kiekvienam įėjimo domenui
  diagnostics: DomainDiagnostic[]; // vienas įrašas kiekvienam domenui
  summary: ProfilingBatchSummary;
};

type DomainDiagnostic = {
  domain: string;
  reused: boolean;
  status: CompanyProfile['status'];
  gapsAfterFirst: { market: boolean; contact: boolean } | null;
  gapsAfter: { market: boolean; contact: boolean } | null;
  links: Array<{ id: string; url: string; kind: 'delivery' | 'contact' }>;
  selectedPages: Array<{ kind: 'delivery' | 'contact'; url: string }>;
  secondCall:
    | 'reused'
    | 'no-gap'
    | 'no-page'
    | 'fetch-failed'
    | 'short-content'
    | 'second-call'
    | 'second-call-failed'
    | 'error';
  reason: string;
  /** Tikslus antrą kvietimą pasiekęs tekstas po cap; [] jei kvietimo nebuvo. */
  newPages: Array<{
    kind: 'delivery' | 'contact';
    url: string;
    title: string | null;
    text: string;
  }>;
  /** Neapdorotas antras atsakymas; '' jei kvietimo nebuvo. */
  secondRaw: string;
  dropped: DroppedItem[];
  fetches: number;
  llmCalls: number;
};

type ProfilingBatchSummary = {
  domains: number;
  reused: number;                  // jau išsaugoti profiliai, šįkart nemokami
  firstCallOnly: number;           // baigėsi be antro LLM kvietimo
  secondCall: number;              // antras kvietimas įvyko ir pavyko
  secondCallFailed: number;        // antro kvietimo klaida, profilis iš 04.2
  errors: number;                  // aiškiai užfiksuota domeno klaida
  newFetches: number;
  newLlmCalls: number;
  newPromptTokens: number;
  newCompletionTokens: number;
};
```

---

## 3. Duomenų modelis

### 3.1 LLM atsakymas (model-facing)

Modelis grąžina faktus, ne sprendimus. Kiekvieną 03 pasiūlymą jis privalo
pakartoti su tuo pačiu `id` ir nepakeistais `verdict` / `traits`.

```ts
type CompanyProfilingAnswer = {
  company: {
    name: string | null;
    legalName: string | null;
    code: string | null;          // įmonės kodas / NIP / IČO… kaip parašyta
    vat: string | null;
    address: string | null;
    city: string | null;
    country: string | null;
    emails: Array<{ value: string; label: 'sales' | 'general' | null; sourceUrl: string }>;
    phones: Array<{ value: string; label: 'sales' | 'general' | null; sourceUrl: string }>;
    contactFormUrl: string | null;
  };
  offers: Array<{
    id: string;                   // 03 puslapio id, nepakeistas
    marketEvidence: Array<{
      channel: 'delivery' | 'pickup' | 'purchase';
      direction: 'allows' | 'restricts';
      scope: 'domain' | 'offer';
      appliesTo: string[];        // offer id sąrašas; scope='domain' — visi, kuriems galioja
      quote: string;              // pažodžiui iš pateikto teksto
      sourceUrl: string;
    }>;
    prices: Array<{
      amount: number;
      currency: string | null;
      unit: 'm2' | 'm' | 'pc' | 'pack' | null;
      vatIncluded: boolean | null;
      priceType: 'exact' | 'from';
      variant: string | null;
      quote: string;              // pažodžiui
      sourceUrl: string;
    }>;
  }>;
  nextPage: { id: string; kind: 'delivery' | 'contact' } | null;
  notes: string | null;
};
```

### 3.2 Išsaugomas profilis (po deterministikos)

```ts
type MarketStatus = 'target' | 'other' | 'unclear';

type CompanyProfile = {
  domain: string;                 // kaip įėjime
  registrableDomain: string;      // dedupe raktui
  status: 'profiled' | 'needs_review' | 'rejected' | 'error';
  error?: { code: 'fetch_failed' | 'llm_failed' | 'schema_invalid' | 'no_sources'; message: string };

  company: {
    name: string | null; legalName: string | null;
    code: string | null; vat: string | null;
    address: string | null; city: string | null; country: string | null;
    emails: Array<{ value: string; label: 'sales' | 'general' | null; sourceUrl: string }>;
    phones: Array<{
      value: string;                       // originali reikšmė, kaip puslapyje
      normalised: string | null;           // tik jei žinomas šalies kodas
      label: 'sales' | 'general' | null;
      sourceUrl: string;
    }>;
    contactFormUrl: string | null;
    sources: string[];                     // visi panaudoti URL
  };

  offers: Array<{
    id: string;
    item: string;
    verdict: 'a' | 'b';                    // iš 03, nepakeistas
    traits: Record<string, 'confirmed' | 'differs' | 'unknown'>;
    pageIds: string[];
    marketFrom03: MarketStatus;            // 03 faktas
    market: {
      status: MarketStatus;
      resolvedBy: 'evidence' | 'none';     // 03 statusas niekada nepaveldimas
      evidence: MarketEvidence[];          // tik sprendimą lėmusios citatos
      channels: Record<'delivery' | 'pickup' | 'purchase', 'open' | 'closed' | 'unknown'>;
      conflict: boolean;                   // vienodos apimties taisyklės prieštarauja
    };
    prices: Price[];
  }>;

  usage: DomainUsage;
};

type MarketEvidence = {
  channel: 'delivery' | 'pickup' | 'purchase';
  direction: 'allows' | 'restricts';
  scope: 'domain' | 'offer';
  appliesTo: string[];
  quote: string;
  sourceUrl: string;
};

type Price = {
  amount: number;
  currency: string | null;
  unit: 'm2' | 'm' | 'pc' | 'pack' | null;
  vatIncluded: boolean | null;
  priceType: 'exact' | 'from';
  variant: string | null;
  quote: string;
  sourceUrl: string;
};

type DomainUsage = {
  llmCalls: number;               // 1 arba 2
  promptTokens: number | null;
  completionTokens: number | null;
  fetches: number;                // homepage + iki 2 spragų puslapių (1..3)
  fetchCredits: number | null;    // null, kai tiekėjas negrąžino skaičiaus
  durationMs: number | null;      // null istoriniam įrašui be matavimo
};
```

`durationMs` naujiems domenams matuojamas nuo to domeno 04.1 pradžios iki
profilio suformavimo. `fetches` apima **visus** nuskaitymus: pagrindinį puslapį
ir iki dviejų spragų puslapių. Istoriniam `pirtele.lt` profiliui trukmė `null`,
o `fetches = 3`.

`market` yra tas pats `MarketDecision`, kurį grąžina `deriveMarket()`
(`company-profiling.types.ts`), todėl `resolvedBy`, `channels` ir `conflict`
negali būti praleisti ar pakeisti kita reikšme.

---

## 4. Rinkos sprendimo taisyklės

Modelis pateikia tik įrodymus: kiekviena citata nurodo kanalą
(`delivery | pickup | purchase`), kryptį (`allows | restricts`) ir apimtį
(`scope`). Įsigyti pasiūlymą galima dviem būdais — pristatymu arba atsiėmimu.
`purchase` yra teiginys apie **visą pasiūlymą**, o ne trečias būdas, todėl jo
apribojimas paveikia abu būdus.

Kiekvienam kanalui `c` atskirai:

```
C = evidence.where(o.id in appliesTo and channel = c)

1. jei C turi scope='offer' įrodymų — naudojame tik juos: konkreti prekė
   nugali bendrą taisyklę tam pačiam kanalui;
2. kitu atveju naudojame scope='domain' įrodymus;
3. tame pačiame lygyje radus ir allows, ir restricts → kanalas 'unknown',
   conflict=true;
4. tik allows → 'open'; tik restricts → 'closed'; nieko → 'unknown'.
```

Tada `purchase` kanalo būsena pritaikoma įsigijimo būdams:

- `purchase='closed'` ir `scope='offer'` — uždaromi abu būdai. Jei konkretus
  būdas turi savo `scope='offer'` `allows`, tai tokios pat apimties
  prieštaravimas: būdas lieka `unknown`, `conflict=true`;
- `purchase='closed'` ir `scope='domain'` — bendra taisyklė nusileidžia prekės
  lygio išimčiai; jei būdas turi tik `scope='domain'` `allows`, tai vienodos
  apimties prieštaravimas; kitu atveju būdas uždaromas;
- `purchase='open'` pats būdo neatveria: tai prieinamumo teiginys, o ne
  pristatymo ar atsiėmimo įrodymas.

Galutinė būsena:

```
- bent vienas įsigijimo būdas 'open'                    → target
- kitu atveju conflict=true                             → unclear
- kitu atveju purchase='closed' arba abu būdai 'closed'  → other
- kitu atveju purchase='open'                           → target
- kitu atveju                                           → unclear
```

Prasmė:

- Prekės lygio `purchase` apribojimas („ši prekė parduodama tik Lenkijoje")
  uždaromas visam pasiūlymui ir nugali bendrą domeno pristatymo pažadą, todėl
  `other`. Tos pačios apimties prekės lygio atsiėmimo išimtis su juo
  nesuderinama → `unclear` ir `conflict=true`.
- Bendras „parduodame tik Lenkijoje" nusileidžia konkrečiai prekės atsiėmimo
  išimčiai Vilniuje → `target`.
- `delivery` draudimas uždaro tik pristatymą. Atsiėmimas gali likti atviras, ir
  vieno atviro įsigijimo būdo pakanka `target`.
- Bendras „parduodame Lietuvoje" negali duoti `target`, kai konkrečiai prekei
  uždaryti abu įsigijimo būdai: konkretesnė taisyklė nugali.
- Prekės lygio taisyklė (`scope='offer'`) nugali to paties kanalo domeno
  taisyklę; domeno teiginys tampa kontekstu, ne prieštaravimu.
- Į `evidence` įrašomos tik sprendimą lėmusios citatos; nustelbta to paties
  kanalo domeno citata neišsaugoma.
- Jei įrodymo nėra, `unclear` yra teisėtas galutinis rezultatas; `evidence: []`
  leidžiamas, o `marketFrom03` lieka atskiru lauku ir nėra paaukštinamas.
- Adresas ir valiuta duoda kontekstą, bet niekada nėra `allows` įrodymas.

---

## 5. Sunkiausias atvejis (privalomas testas)

Vienas pardavėjas, du pasiūlymai, skirtingos sąlygos:

```json
{
  "domain": "pvz.lt",
  "registrableDomain": "pvz.lt",
  "status": "profiled",
  "company": {
    "name": "Pavyzdys UAB",
    "legalName": "UAB Pavyzdys",
    "code": "123456789",
    "vat": "LT123456789",
    "address": "Ateities g. 33, Vilnius",
    "city": "Vilnius",
    "country": "Lithuania",
    "emails": [{ "value": "info@pvz.lt", "label": "general", "sourceUrl": "https://pvz.lt/kontaktai/" }],
    "phones": [{ "value": "+370 620 66355", "normalised": "+37062066355", "label": "sales", "sourceUrl": "https://pvz.lt/kontaktai/" }],
    "contactFormUrl": "https://pvz.lt/kontaktai/",
    "sources": ["https://pvz.lt/", "https://pvz.lt/pristatymas/", "https://pvz.lt/kontaktai/"]
  },
  "offers": [
    {
      "id": "03-0001",
      "item": "Pušinės dailylentės 18×95",
      "verdict": "b",
      "traits": { "material": "differs", "treatment": "differs" },
      "pageIds": ["03-0001"],
      "marketFrom03": "target",
      "market": {
        "status": "target",
        "resolvedBy": "evidence",
        "evidence": [
          { "channel": "delivery", "direction": "allows", "scope": "domain",
            "appliesTo": ["03-0001", "03-0002"],
            "quote": "Pristatome visoje Lietuvoje", "sourceUrl": "https://pvz.lt/pristatymas/" }
        ],
        "channels": { "delivery": "open", "pickup": "unknown", "purchase": "unknown" },
        "conflict": false
      },
      "prices": [
        { "amount": 15, "currency": "EUR", "unit": "m2", "vatIncluded": false,
          "priceType": "from", "variant": null, "quote": "18×95 mm nuo 15 €/m²",
          "sourceUrl": "https://pvz.lt/dailylentes/" }
      ]
    },
    {
      "id": "03-0002",
      "item": "Termo abachi dailylentė UTS 15×140",
      "verdict": "a",
      "traits": { "material": "confirmed", "treatment": "confirmed" },
      "pageIds": ["03-0002"],
      "marketFrom03": "unclear",
      "market": {
        "status": "target",
        "resolvedBy": "evidence",
        "evidence": [
          { "channel": "delivery", "direction": "restricts", "scope": "offer",
            "appliesTo": ["03-0002"],
            "quote": "3 m lentų į Lietuvą nepristatome", "sourceUrl": "https://pvz.lt/pristatymas/" },
          { "channel": "pickup", "direction": "allows", "scope": "offer",
            "appliesTo": ["03-0002"],
            "quote": "Atsiėmimas Vilniuje: Ateities g. 33", "sourceUrl": "https://pvz.lt/pristatymas/" }
        ],
        "channels": { "delivery": "closed", "pickup": "open", "purchase": "unknown" },
        "conflict": false
      },
      "prices": [
        { "amount": 69, "currency": "EUR", "unit": "m2", "vatIncluded": false,
          "priceType": "exact", "variant": "UTS 15×140, A rūšis",
          "quote": "Termo abachi dailylentė UTS 15×140 A rūšis – 69 €/m² be PVM",
          "sourceUrl": "https://pvz.lt/termo-abachi-uts-15x140/" }
      ]
    }
  ],
  "usage": {
    "llmCalls": 2, "promptTokens": 14200, "completionTokens": 2100,
    "fetches": 2, "fetchCredits": null, "durationMs": 18400
  }
}
```

Ką šis pavyzdys užfiksuoja:

- `03-0001` (b) turi savo pristatymo citatą → `target`; kaina 15 €/m² lieka
  prie jo. Be citatos jis liktų `unclear`, net jei 03 įrašė `target`.
- `03-0002` (a): domeno pažadas galioja ir jam, bet prekės lygio išimtis uždaro
  pristatymą; nustelbta domeno citata į `evidence` neįrašoma, o atsiėmimas
  Vilniuje jį atveria → `target`.
- 69 €/m² negali atsidurti prie `03-0001`, nors abi kainų citatos yra tame
  pačiame kataloge.
- Tiek `marketFrom03`, tiek galutinis `market.status` matomi ataskaitoje, kad
  būtų galima matuoti, kiek `unclear` pavyko išspręsti.

---

## 6. Etapai

### 04.1 Surenkame vieno domeno duomenis

- Iš 03 paimame visus `a` ir `b` puslapius; kiekvienas tampa offeriu su
  stabiliu `id`. 03.2 rezultatas neturi atskiro puslapio id, todėl 04.1
  priskiria `03-0001`, `03-0002`, … pagal puslapio eilę tame domeno įraše.
  `sourceUrl` saugomas santraukoje, kad kiekvieną offerį būtų galima atsekti
  atgal į jo 03 puslapį.
- **Visi offeriai patenka į santrauką**, net jei ištraukų biudžetas jų neapima:
  santrauka = `id`, `item`, `verdict`, `traits`, `marketFrom03`, trumpa citata,
  `sourceUrl`.
- Ištraukos: maks. **5 puslapiai / 20 000 ženklų**; prioritetas
  `a` > turi kainą > daugiausia patvirtintų trait'ų > `b`; likusieji lieka tik
  santraukoje. Biudžetas skaičiuojamas tik ištraukų tekstui, todėl 17 puslapių
  domenas išlaiko 17 santraukų ir ne daugiau kaip 5 ištraukas.
- Pagrindinis puslapis: `https://{domain}/` per Firecrawl `scrape`
  (markdown + links), 20 000 ženklų, be meniu/cookie triukšmo. Jei domeno
  šaknies puslapis jau yra 03 puslapiuose su turiniu (schema ir `www.`
  nesvarbu) — naudojame jo turinį, nefetchiname ir į ištraukas jo nekartojame.
  Iš to išsaugoto teksto ištraukiamos kontaktų/pristatymo nuorodos į shortlist;
  jei tekstas jokio URL neturi, `links: []` yra teisingas rezultatas.
- Nuorodų shortlist: deterministinis filtras (tas pats host, gylis 1–2,
  raktažodžiai `kontakt|kontakty|pristatym|atsiėmim|delivery|shipping|imprint`),
  maks. 12 nuorodų su `id`, `url`, `anchor`, `kind` (`delivery | contact`).
- Jei homepage fetch nepavyksta, bet yra 03 puslapių su turiniu — tęsiame be
  homepage; jei nėra nieko — domeno įrašas gauna `error.code = 'fetch_failed'`.
- 04.1 rezultatas išsaugomas kaip
  `04.1-profiling-input-<category>-<timestamp>.json` ir perduodamas 04.2;
  LLM kvietimų šiame etape nėra.

### 04.2 Pirmas kvietimas

- Vienas `llmChat` su `company-profiling-v1` promptu vienam domenui.
- Įėjimas: `targetCountry`, `product`, `domain`, visos offerių santraukos,
  atrinktos ištraukos, pagrindinio puslapio tekstas ir nuorodų shortlist.
- Išėjimas: `CompanyProfilingAnswer` (3.1) + `nextPage` (viena nuoroda iš
  shortlist arba `null`).
- `verdict` ir `traits` perimami iš 03 kode; modelis jų negrąžina.
  `market.status` apskaičiuoja `deriveMarket()` tik iš patikrintų įrodymų.
- `03-0001` kartojasi kiekviename domenyje, todėl kvietimo ribose offeris
  siejamas `domain` + `id`; lyginant skirtingus paleidimus naudojamas
  `sourceUrl`.
- **Citata ir šaltinis** — kiekviena įrodymo ar kainos citata turi būti rasta
  būtent tame `sourceUrl`, kuris buvo perduotas šiam domenui (homepage arba
  ištrauka). Kitaip įrodymas/kaina atmetama su priežastimi, o offeris lieka.
- **Kaina** — priimama tik `a` offeriui, kai citata yra tame puslapyje, sumą
  galima rasti citatoje, valiuta žinoma, o citatos langas siejasi su produktu.
  Kito produkto kaina atmetama.
- **nextPage** — `nextPage.id` turi būti šio domeno shortliste; jei ne —
  `nextPage = null` su priežastimi.
- Išsaugomas pirmo kvietimo rezultatas: `domain`, `promptVersion`, `model`,
  `usage` (jei tiekėjas grąžino), visi offeriai su rinka ir kainomis bei
  atmestų įrodymų/kainų priežastys.

### 04.3 Spragų užpildymas

- Spragos:
  - **rinka** — bent vienas `a` offeris yra `unclear`, **arba** domenas neturi
    nė vieno `a` offerio ir bent vienas jo `b` offeris yra `unclear`. Taip
    patikrinami ir domenai, kurių visi offeriai yra `b + unclear`: kategorijos
    pardavėjai yra mūsų tyrimo tikslas;
  - **kontaktas** — nėra el. pašto ir nėra kontaktų formos. Vien rastas
    telefonas šios spragos neuždaro, nes šiame procese susisiekiame laišku;
    telefonas lieka papildomu kontaktu.
- Fetchiname **iki 2 puslapių**: pristatymo/atsiėmimo (jei rinkos spraga) ir
  kontaktų (jei kontakto spraga). Abu gali būti fetchinami vienu metu.
  - rinkos puslapį pirmiausia imame iš 04.2 `nextPage`, jei jo
    `kind='delivery'`, kitu atveju — pirmos domeno `delivery` nuorodos;
  - jei delivery nuorodos nėra, rinkos spragai imame **vieną contact
    nuorodą**, net kai el. paštas jau rastas: kontaktų puslapis gali nurodyti
    parduotuvę, pardavimo/tiekimo kontaktą ar kitą pirkimo Lietuvoje faktą;
  - kontaktų spragai imame contact nuorodą (tą pačią, jei ji jau pasirinkta
    rinkai); tas pats URL nenaudojamas du kartus.
- Kontaktų puslapio turinys rinkos nekeičia automatiškai: parduotuvės vieta ir
  pardavimo teiginys vertinami konkrečiam offeriui; vien įmonės registracijos
  adresas palieka `unclear`.
- Antras `llmChat` su tuo pačiu promptu + `previous` (pirmas atsakymas) +
  naujų puslapių turinys. Atsakymas sujungiamas su pirmuoju **kode**: jei antras
  atsakymas praleidžia jau patvirtintą kainą ar kontaktą, senoji reikšmė
  išlieka; nauji faktai validuojami pagal jų URL.
- Antras kvietimas praleidžiamas, jei nebuvo sėkmingo fetch arba visas naujas
  turinys < 200 ženklų.
- Antras kvietimas neturi kurti naujų offerių ir negali keisti `verdict`.
- Išsaugomas 04.3 rezultatas: kiekvienam offeriui `before` → `after` rinkos
  statusas su sprendimą pagrindžiančia citata ir URL, įmonės lygmeniu — ar
  rastas el. paštas arba forma, kiek buvo fetch'ų ir LLM kvietimų, abiejų
  kvietimų `usage`.
- Kiekvienam domenui `diagnostics` įrašas: likusios spragos po 04.2 ir po
  04.3, visos 04.1 nuorodos, atrinkti spragų puslapiai, `secondCall` baigtis
  (`no-gap`, `no-page`, `fetch-failed`, `short-content`, `second-call`,
  `second-call-failed`, `error`, `reused`), **tikslus antram kvietimui
  perduotas `newPages` tekstas po visų trumpinimų**, neapdorotas antras
  atsakymas (`secondRaw`) ir jau turimi `dropped` kodai. `newPages` saugomas
  prieš kvietimą, todėl išlieka ir jo klaidos atveju; tą patį įėjimą galima
  naudoti promptų palyginimui be naujo fetch.

### 04.4 Įrašome rezultatą

- 04.4 suformuoja galutinį `CompanyProfile` iš 04.3 `after`: **0 fetch ir 0
  LLM kvietimų**.
- `offers` lieka 03 eilėje; `pageIds = [offer.id]`, `verdict` / `traits` /
  `marketFrom03` nepakeisti, `market` ir `prices` iš 04.3 `after`.
- `company` iš 04.3 `after`: juridinis pavadinimas, kodas, PVM kodas, adresas,
  miestas, el. paštai, telefonai su `normalised` (kai yra šalies kodas) ir
  kontaktų forma. `sources` — visi panaudoti URL.
- Įmonės suvestinėje (`summary`) ta pati kainos citata rodoma **vieną kartą**,
  su visais offeriais, kurie ja remiasi; offerių `prices` išlaiko abu ryšius.
  Jei kainos citata nepatvirtinta, kaina profilyje lieka tuščia (3D atvejis).
- Deterministinės patikros (7 skyrius), tada `CompanyProfile` su `status`.
- `status` (trys šakos):
  - `profiled` — yra įmonės pavadinimas ir bent vienas offeris su `target`;
  - `rejected` — offerių yra ir **visi** jie `other`;
  - `needs_review` — visi kiti atvejai: bent vienas `unclear`, mišrūs `target`/`other`, arba `target` be įmonės pavadinimo. Pavadinimas gali likti `null`; pirkėjui domeną rodyti galima ir be jo;
  - `error` — nepavyko surinkti duomenų (atskiras kelias, ne statuso šaka).
- `unclear` profilis **neišmetamas** — jis patenka į peržiūrą su įrodymais.

---

## 7. Deterministinės patikros (po LLM, prieš įrašant)

1. **Citata** — kiekviena `quote` turi būti pažodinė fetchinto puslapio teksto
   dalis (normalizuoti tarpai). Nepraėjo → įrodymas/kaina išmetama su priežastimi.
2. **Nuoroda** — `sourceUrl` turi būti tarp pateiktų (03 arba fetchintų) URL;
   modelio sugalvotas URL atmetamas.
3. **Offer id** — visi 03 id; naujų nėra, trūkstamų nėra. Jei modelis offerį
   praleido, jis atstatomas su savo 03 duomenimis (`id`, `item`, `verdict`,
   `traits`, `pageIds`, `marketFrom03`) ir `notes`, o `prices` lieka tuščias.
   `market` apskaičiuojamas tuo pačiu `deriveMarket(id, [])` keliu: `status:
   'unclear'`, `resolvedBy: 'none'`, `channels` visi `unknown`, `conflict:
   false`. `marketFrom03` nepaaukštinamas.
4. **Kaina**:
   - `amount` parsina ir yra **kainos išraiškos** dalis (šalia valiutos ar
     vieneto), ne matmuo ar kodas; `quote` turi tą patį skaičių;
   - kataloge kaina imama iš **to paties produkto įrašo** — nuo jo antraštės
     iki kitos produkto antraštės; įrašo tekstas turi atitikti konkretaus 03
     offerio `item` ir modelio nurodytą `variant`, jei jis duotas;
   - kito produkto įrašo kaina atmetama, net jei citata tame puslapyje yra;
   - `currency` iš žinomo sąrašo, `unit` iš whitelist'o;
   - kitaip kaina atmetama — offeris lieka.
5. **Rinka** — `evidence.appliesTo` ⊂ offer id. Kai `scope='offer'`,
   `appliesTo` turi būti **tik** to bloko offerio id; kai `scope='domain'`, gali
   apimti kelis žinomus offerius. Kitu atveju įrodymas atmetamas, o
   `deriveMarket()` jo nebepritaiko kitai prekei.
6. **Kontaktai**:
   - el. paštas lyginamas su **visu puslapyje išspausdintu adresu** (ne
     `includes()` fragmentu), kitaip `b2b-info@…` atstotų `info@…`;
   - telefonas turi būti viena ištisinė telefono išraiška su leidžiamais tarpais
     ir skirtukais; skaitmenys iš kainų, matmenų ir pašto kodų nesujungiami;
   - `contactFormUrl` priimamas tik kai perduotas puslapio tekstas ar nuorodos
     anchor patvirtina formą. Nuoroda į kontaktų puslapį gali būti `nextPage`,
     bet savaime nėra forma.
7. **Delivery kryptis** — `delivery / restricts` citata priimama tik su
   aiškiu apribojimu („tik", „tylko", „only", neigiamas veiksmažodis ir pan.),
   ir tas žymuo turi sietis su **vieta**, ne su pristatymo laiku.
   „Pristatome visoje Lenkijoje“ palieka Lietuvos kanalą `unknown`;
   „pristatome tik Lenkijoje“ pagrindžia `closed`; „į Lietuvą pristatome tik
   darbo dienomis“ yra laiko sąlyga, ne šalies apribojimas. Be žymens ar su
   laiko žymeniu įrodymas atmetamas su `direction_unsupported`.
8. **Geografija** — validatorius nustato **poveikį tikslinės šalies
   pirkėjui**, o ne tik šalių pavadinimus.
   - tikslinę šalį ar ES/pasaulį apimantis `allows` → `allow`;
   - „Į Lietuvą nepristatome“ → `deny` (`closed`);
   - „Pristatome visoje ES, išskyrus Lietuvą“ → `deny` (`closed`);
   - „Pristatome tik Latvijoje“ → `deny` (`closed`);
   - „Į Latviją nepristatome“ → `unknown` (ne apie Lietuvą);
   - užsienio šalį vienintelę nurodantis paprastas `allows` → `unknown`;
   - `delivery`/`purchase` be vietos → `unknown`; kito šalies paminėjimas
     kitur puslapyje jo nepaverčia `allow`;
   - `pickup` be konkrečios vietos → `unknown`; Vilnius turi būti susietas su
     konkrečia atsiėmimo/parduotuvės vieta, o ne su registracijos adresu;
   - `restricts` poveikis skaičiuojamas pagal tą pačią logiką; modelio
     `direction` pakeičiamas validatoriaus nustatytu `allow`/`deny`.
   Pataisa neturi atmesti citatos vien dėl kitos šalies paminėjimo.
9. **Draudžiama** — sugalvoti el. paštą, telefoną, kodą, adresą, kainą.

---

## 8. Prompto struktūra

Vienas šablonas `company-profiling-v1`, kviečiamas 1–2 kartus.

```
[role]      You build ONE company profile for one website.
[input]     targetCountry, product, domain, offers (summary),
            excerpts (with page ids), homepage, links (id + url + anchor + kind),
            previous (only in the second call), newPages (only in the second call)
[task 1]    Company identity and contacts (name, legal name, code, vat,
            address, emails, phones, contact form URL). Copy as printed.
[task 2]    For every supplied offer id: return market evidence with channel
            (delivery|pickup|purchase), direction (allows|restricts), scope
            (domain|offer), appliesTo, a verbatim quote and the source URL.
[task 3]    Prices only for verdict 'a' offers: amount, currency, unit,
            VAT flag, exact|from, variant, verbatim quote, source URL.
[task 4]    Choose at most one next page from the supplied link ids, or null.
[hard rules]
            - Use only supplied text. Never invent. No web search.
            - Do not return a market status, a verdict, traits or a confidence
              score; those are inherited from 03 or derived in code.
            - Every quote must be found in the supplied text of the URL named
              in its sourceUrl; the same words on another page do not count.
            - A price must sit next to the product words; delivery fees,
              cart totals, crossed-out and other products' prices do not count.
            - A phone is a contact only when the page labels it as one.
            - A delivery policy is not a product exclusion: report direction
              and scope, not a conclusion.
            - Return JSON only, exactly the schema below.
[output]    CompanyProfilingAnswer (3.1)
```

Antras kvietimas prideda:

```
[previous]  the exact JSON from the first call
[newPages]  url + markdown (capped)
Merge new evidence into the existing offers; keep all offer ids; do not
re-extract from scratch; if new text contradicts previous claims, prefer the
newer, more specific evidence and note the conflict.
```

---

## 9. Biudžetai ir usage

- Vienam domenui: **iki 2 LLM kvietimų** ir **iki 2 papildomų puslapių
  nuskaitymų** (be pagrindinio puslapio).
- `fetchCredits` — `null`, kai Firecrawl/Exa negrąžina kreditų skaičiaus;
  `0` draudžiamas kaip „nemokama" reikšmė.
- `usage` rašomas kiekvienam domenui; `fetches` apima homepage ir spragų
  puslapius. Batch `summary` ataskaitoje matoma:
  - kiek domenų baigėsi po pirmo kvietimo;
  - kiek prireikė antro (ir kiek antras nepavyko);
  - kiek domenų buvo pakartotinai panaudoti iš išsaugotų profilių;
  - kiek naujai sunaudota nuskaitymų, LLM kvietimų ir žetonų.
- `durationMs` naujiems domenams matuojamas nuo 04.1 pradžios iki profilio
  suformavimo; istoriniam įrašui lieka `null`.
- `llmChat` turi grąžinti `usage` (OpenAI suderinamas `usage` laukas); tipas
  `DeepSeekResponse` papildomas, kad nebūtų numetamas.

---

## 10. Priėmimo kriterijai ir testai

**Auksiniai 5 domenai (rankinis žymėjimas prieš 25):**

1. `a + target` (pvz. `pirtele.lt`)
2. `a + unclear`, užsienio domenas (pvz. `saunainter.com`)
3. `b + target` (pvz. `medziosandelis.eu`)
4. keli offeriai skirtingose rinkose — 5 skyriaus scenarijus
5. tik `b` domenas be jokio `a` (pvz. `termogaminiai.lt`)

**25 domenų paleidimas** (`03.2-result25.json`: 25 domenai, 78 puslapiai,
27 `a` / 51 `b`, 61 `target` / 17 `unclear` / 0 `other`):

- 25/25 domenų turi `status` (įskaitant `error`);
- kiekviena rinka ir kaina turi `sourceUrl` + `quote`, o citata praeina
  pažodinę patikrą;
- nė vieno lauko be šaltinio;
- **tas pats domenas išlaiko `b + target` ir `a + unclear`** (kai įrodymo
  nerasta) arba `a + target` (kai rastas atsiėmimas) — bet niekada nesumaišo
  jų į vieną;
- kaina nepersikelia iš vieno offerio į kitą;
- `other`šaka — dirbtinis testas: domenas su `scope='offer'` draudimu, kurio
  neatveria joks `allows`; tikimasi `other`;
- ataskaitoje: kiek domenų baigė pirmu kvietimu, kiek antru, kiek fetch'ų,
  kiek tokenų, kiek laiko.

---

## 11. Atviri klausimai

1. Ar `purchase` (viso pasiūlymo) teiginiui reikia atskiro įrodymo tipo, ar
   užtenka kanalo pavadinimo? Šiandien „galima įsigyti tik Lenkijoje“ eina per
   `purchase`, o „pristatome tik į Lenkiją“ — per `delivery`.
2. Ar adresas ir valiuta gali kada nors būti `allows` įrodymas? Šiandien ne —
   jie lieka kontekstu ir nekeičia `market.status`.

Rinkos taisyklės gyvena kode: `company-profiling.market.ts`. Kliento lentelė
(keturi priėmimo atvejai, atvirkštinis atvejis ir įrodymų tvarkos testas) —
`apps/api/test/company-profiling.market.test.ts`.
