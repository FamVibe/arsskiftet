---
name: arsskiftet
description: Bokslutskoll och skatteplanering för enskild firma inför årsskiftet. Går igenom vad som hindrar bokslutet, fyller i NE-bilagans sida 2 med periodiseringsfond och räntefördelning, uppskattar hur mycket skatt och egenavgifter valen sparar och visar allt som en interaktiv sida kopplad till Accounted. Använd när företaget är en enskild firma och någon nämner bokslut, årsskiftet, NE-bilagan, periodiseringsfond, räntefördelning, egenavgifter eller frågar hur mycket skatt de kan spara i år.
title: Årsskiftet för enskild firma
kind: workflow
author: XRay89
industries: []
language: sv
---

# Årsskiftet för enskild firma

Den här skillen gör samma sak som sidan Årsskiftet (github.com/FamVibe/arsskiftet), men i samtalet och med din egen koppling till Accounted. Den läser bara. Inget bokförs och inget ändras i Accounted.

## 1. När skillen ska användas

- Företaget i Accounted är en enskild firma. För ett aktiebolag gäller andra regler: använd Accounteds egna skills för bokslut och skatteplanering i aktiebolag.
- Ägaren frågar om bokslutet, NE-bilagan, periodiseringsfond, räntefördelning eller vad de kan göra före årsskiftet.

## 2. Arbetsgång

1. **Räkenskapsåret.** Hämta perioderna med `accounted_list_fiscal_periods`. Välj den period som innehåller dagens datum, annars den senaste.
2. **Innan bokslutet.** Kör `accounted_year_end_readiness` för perioden. Gå igenom varje blockerare med vanliga ord och säg vad ägaren gör åt den:
   - `period_not_ended`: året pågår. Bokslutet görs efter sista dagen.
   - `unbooked_transactions`: föreslå skillen `bookkeep`. Förslagen läggs fram för ägarens godkännande.
   - `draft_entries`: utkasten ska bokföras eller tas bort.
   - `unexplained_voucher_gap`: verifikationsnumren ska löpa utan luckor (BFNAR 2013:2 punkt 5.9). Ägaren skriver varför numret saknas.
   - `trial_balance_unbalanced`: huvudboken balanserar inte och felet måste hittas först.
   Kör också `accounted_propose_accruals` och säg hur många förslag på periodiseringar som finns.
3. **Frågor till ägaren.** Ställ dem i ett och samma meddelande. Fyll i det du redan vet:
   - kapitalunderlaget för räntefördelning (förra årets NE, fältkod 8009) och ett sparat fördelningsbelopp (8011)
   - tidigare periodiseringsfonder, med år och belopp (R34 i tidigare NE-bilagor). En enskild firma bokför inte fonderna, så de finns inte i Accounted.
   - lön och annan förvärvsinkomst för året, och kommunalskatten (snittet 2026 är 32,38 %)
4. **NE-bilagan.** Kör `accounted_preview_ef_declaration` med svaren: `kapitalunderlag`, `sparat_fordelningsbelopp`, `pfond_existing_fonder` och, om ägaren vill, `pfond_desired_amount`. Utan önskat belopp föreslår Accounted det högsta tillåtna. Visa rutorna R12, R29, R30–R35, R42, R43 och R47 eller R48 som en tabell, och lista Övriga uppgifter (8009–8012).
5. **Vad valen betyder i kronor.** Räkna samma sak utan val, alltså utan fond och utan positiv räntefördelning, och jämför. Uppskatta skatt och avgifter på överskottet R47:
   - egenavgifter 28,97 % (10,21 % för den som är född 1938–1958, särskild löneskatt 24,26 % vid passiv näringsverksamhet)
   - kommunalskatt enligt ägarens kommun
   - 20 % statlig skatt på den del av lön plus R47 som ligger över brytpunkten 660 400 kr (760 500 kr för den som fyllt 66 vid årets början)
   - 30 % skatt på kapital för räntefördelningen i R30
   Säg att det är en uppskattning: grundavdrag, jobbskatteavdrag och nedsättningen av egenavgifterna är inte med. Säg också att en periodiseringsfond skjuter upp skatten och ska tas upp senast det sjätte året efter avsättningen.
6. **Viktiga datum.** Räkenskapsårets sista dag, sista dag att deklarera (2 maj året efter, eller närmaste vardag om det är en helg), och när varje fond senast ska tas upp.
7. **Sidan.** Erbjud att visa allt som en interaktiv sida. Om du kan publicera artefakter publicerar du `index.html` från den här mappen oförändrad. Ge den kopplingen till Accounted med verktygen `accounted_list_fiscal_periods`, `accounted_get_agent_briefing`, `accounted_year_end_readiness`, `accounted_propose_accruals` och `accounted_preview_ef_declaration`, och möjligheten att spara filer (för PDF:en). Sidan läser då ägarens egen bokföring. Kan du inte publicera, hänvisa till github.com/FamVibe/arsskiftet och `npm start`, där ägaren loggar in med Accounted.

## 3. Regler

- Bokför aldrig något. Periodiseringsfond, räntefördelning och egenavgifter i en enskild firma görs bara i deklarationen.
- Gissa inte kapitalunderlag eller fonder. Fråga ägaren, eller räkna utan och säg det.
- Säg att siffrorna är preliminära när Accounted markerar dem så, och när året inte är slut.
- R15–R28, R36–R39 (expansionsfond) och R44–R46 räknas inte här. Säg det om ägaren kan ha sådana poster.
- Detta är ingen skatterådgivning. Föreslå en redovisningskonsult när valen är stora eller osäkra.

## Källor

- Skatteverket, Belopp och procent 2026: egenavgifter, skiktgräns 643 000 kr och brytpunkt 660 400 kr.
- Riksgälden: statslåneräntan 2,55 % den 30 november 2025 och 2,88 % den 30 november 2026. Positiv räntefördelning är statslåneräntan plus 6 procentenheter, alltså 8,55 % för 2026 och 8,88 % för 2027.
- Regeringen, Förbättrade skattemässiga villkor för enskilda näringsidkare: beloppsgränsen för positiv räntefördelning är slopad och gränsen för negativ räntefördelning är −500 000 kr från 2025.
- SCB, Kommunalskatterna 2026: snittet 32,38 %.
- Accounteds öppna källkod, `lib/bokslut/enskild-firma`.
