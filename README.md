# Årsskiftet

Bokslutskoll och skatteplanering för enskild firma som bokför i [Accounted](https://accounted.se).

Sidan visar vad som återstår innan räkenskapsåret kan stängas. Den låter dig också pröva periodiseringsfond och räntefördelning medan NE-bilagans sida 2 fylls i framför dig. Du ser direkt hur mycket skatt och egenavgifter valen sparar i år. Inget bokförs: en enskild firma gör de här valen bara i deklarationen.

![Årsskiftet: dagar kvar av räkenskapsåret](docs/oversikt.png)

[Film, 28 sekunder](docs/demo.mp4)

## Funktioner

- **Innan bokslutet:** en checklista från Accounteds egen bokslutskontroll. Den tar upp obokförda banktransaktioner, utkast, luckor i verifikationsnumren, om huvudboken balanserar och periodiseringar, och säger vad du ska göra med varje punkt.
- **Planera skatten:** ett reglage för periodiseringsfonden, upp till 30 % av R33. Du fyller också i kapitalunderlaget för räntefördelningen och de tidigare fonder som du har. En fond som har nått sitt sjätte år tas upp automatiskt i R32.
- **NE-bilagan, sida 2:** rutorna R12 till R43 och överskottet eller underskottet (R47 eller R48), med samma regler som Accounteds motor. Rutor som ändras blinkar till, så att du ser vad varje val påverkar. Övriga uppgifter som 8009 och 8011 listas under rutorna.
- **Prognos för helåret:** det bokförda resultatet räknas upp till hela året, så att du kan planera före årsskiftet.
- **Vad det betyder i kronor:** en uppskattning av hur mycket lägre skatt och egenavgifter blir i år med dina val, och din marginalskatt i firman. Uppskattningen räknar med kommunalskatt, statlig skatt över brytpunkten och 30 % skatt på kapital för räntefördelningen.
- **Kontroll mot Accounted:** i Claude låter knappen *Låt Accounted räkna om* Accounted beräkna samma val. Sidan visar om alla rutor stämmer.
- **Viktiga datum:** räkenskapsårets sista dag, sista dag att deklarera, och när fonderna ska tas upp.
- **PDF:** ett bokslutsunderlag med checklistan, NE-rutorna, valen och datumen.

![Planera skatten och NE-bilagan](docs/planera.png)

## Kom igång

Det finns fyra sätt att använda Årsskiftet.

**1. I Claude med Accounted kopplat.** Sidan använder din inloggning, så ingen nyckel behövs. Den använder fem verktyg som alla läser:

| Verktyg | Används till |
|---|---|
| `accounted_list_fiscal_periods` | Räkenskapsåret |
| `accounted_get_agent_briefing` | Företagets namn |
| `accounted_year_end_readiness` | Bokslutskollen |
| `accounted_propose_accruals` | Förslag på periodiseringar (bara antalet) |
| `accounted_preview_ef_declaration` | Bokfört resultat, R13 och R14, och kontrollen av rutorna |

**2. På din dator.** Det krävs Node.js 18 eller senare, men inga paket.

```
git clone https://github.com/FamVibe/arsskiftet.git
cd arsskiftet
npm start
```

På Windows kan du i stället dubbelklicka på `start.cmd`. Sidan öppnas på http://localhost:5175. Sedan är det två klick:

1. Klicka på **Logga in med Accounted** högst upp.
2. Klicka på **Tillåt åtkomst** i Accounted. Du kommer tillbaka till sidan med din bokföring.

Accounted ger sidan bara läsrätt, och ingen nyckel behövs. Inloggningen hålls i minnet i servern på din dator. Den försvinner när du klickar på Koppla från eller stänger servern. Kopplingen syns också i Accounted under Agenter, Koppla en agent, där du kan ta bort den.

Accounteds API har ingen kontroll av obokförda banktransaktioner. På din dator visar sidan därför den punkten som något du själv behöver titta efter. I Claude kontrolleras den.

<details>
<summary>Hellre en API-nyckel?</summary>

Skapa en nyckel i Accounted under Inställningar, API och MCP, och välj snabbvalet *Bara läsa*. Sidan använder `reports:read` och `compliance:read`. Klicka sedan på *Koppla med en API-nyckel i stället* på sidan och klistra in nyckeln. Du kan också spara den i Windows med `setx ACCOUNTED_API_KEY "gnubok_sk_..."` och starta i ett nytt fönster. Så tar du bort den: `reg delete HKCU\Environment /v ACCOUNTED_API_KEY /f`.

</details>

**3. Som skill i Claude.** Då bygger din egen Claude sidan åt dig, kopplad till *din* Accounted. Den som öppnar en delad länk till någon annans sida kan inte läsa sin egen bokföring, men med skillen blir sidan din egen.

1. Koppla Accounted i Claude: [accounted.se/docs/api/anslut-claude](https://www.accounted.se/docs/api/anslut-claude).
2. Installera skillen med `npx skills add FamVibe/arsskiftet`, eller ladda upp mappen [`skills/arsskiftet`](skills/arsskiftet) som skill i Claude.
3. Skriv till exempel *"Hur ser mitt årsskifte ut?"* eller *"Hur mycket kan jag sätta av till periodiseringsfond i år?"*

Claude går då igenom bokslutet och NE-bilagan i samtalet, och erbjuder att visa samma sida som här.

**4. Bara exemplet.** Öppna sidan utan koppling så visas ett påhittat företag, Ekholms Trädgårdstjänst.

## Så räknar sidan

Rutorna följer reglerna i Accounteds öppna källkod (`lib/bokslut/enskild-firma`), och testerna använder samma värden som Accounteds egna tester.

- **R29** är bokfört resultat (R12) plus kostnader som inte får dras av (R13) minus intäkter som inte ska beskattas (R14).
- **Räntefördelning (R30 och R31):** positiv räntefördelning är statslåneräntan plus 6 procentenheter. För inkomståret 2026 blir det 8,55 %. Den får vara högst R29. Det som inte används sparas till nästa år. Negativ räntefördelning är obligatorisk när kapitalunderlaget är mindre än −500 000 kr. Ett räkenskapsår som inte är tolv månader jämkas.
- **Periodiseringsfond:** fonder från tidigare år som har nått sjätte året tas upp i R32. Årets avsättning i R34 får vara högst 30 % av R33.
- **Egenavgifter (R43):** schablonavdraget är 25 % av R42. Det är 10 % för den som är född 1938–1958 och 20 % vid passiv näringsverksamhet.
- **Skatten** är en uppskattning. Sidan räknar egenavgifter på 28,97 % och kommunalskatt på överskottet. Över brytpunkten 660 400 kr tillkommer 20 % statlig skatt, och räntefördelning beskattas med 30 % som kapital. Grundavdrag, jobbskatteavdrag och nedsättningen av egenavgifterna är inte med. Uppskattningen duger för att jämföra val, men den ersätter inte beskedet om slutlig skatt.
- **Sista dag att deklarera** är 2 maj året efter, eller närmaste vardag efter om den 2 maj är en helg. Datumet gäller när du deklarerar själv utan anstånd.
- **Det här räknas inte:** expansionsfond (R36 och R37), justeringarna i R15–R28 och R44–R46, och förra årets egenavgifter (R40 och R41). Sidan säger det under rutorna.

Källor: Skatteverkets *Belopp och procent 2026*, Skatteverkets sida om att deklarera enskild näringsverksamhet, och SCB:s kommunalskatter 2026.

## Säkerhet och integritet

- **Bara läsning:** koden innehåller inga anrop som skriver till Accounted. I Claude använder sidan fem verktyg, och alla läser. Den lokala servern gör bara GET-anrop mot bokföringen. De enda andra anropen är inloggningen, och ett test kontrollerar det.
- **Inloggning utan lösenord på sidan:** du loggar in hos Accounted, inte på sidan. Servern använder OAuth med PKCE och ber bara om läsrätt (`reports:read` och `compliance:read`).
- **Nyckeln stannar hos dig:** nyckeln från inloggningen, eller den du klistrar in, hålls bara i minnet i servern på din dator. Den skickas bara till Accounted, aldrig till webbläsaren, och sparas aldrig på disk. Koppla från återkallar inloggningen hos Accounted.
- **Koppla från när du vill:** knappen Koppla från gör att servern glömmer nyckeln direkt. I Claude visar knappen Visa exemplet det påhittade företaget, så att du kan visa sidan utan dina siffror.
- **Bara lokalt:** servern lyssnar bara på `127.0.0.1:5175` och svarar bara på anrop från den egna sidan.
- **Dina val sparas i webbläsaren:** kapitalunderlag, fonder och de andra valen sparas i webbläsarens lagring för ditt företag. De skickas ingenstans.
- **Inga extra beroenden:** sidan har ingen statistik och inga spårare. Utanför Accounted hämtar den bara typsnitten från Google Fonts, och jsPDF från cdnjs när du klickar på PDF.
- **Exemplet är påhittat:** exempelföretaget och alla siffror i bilderna och filmen är påhittade.

## Tester

```
npm test
```

29 tester körs med Node:s inbyggda testverktyg.

- **NE-rutorna:** samma fall som i Accounteds motor, till exempel räntefördelning, fonder i sjätte året och R13/R14. Dessutom fyra fall där samma val skickades till Accounted och svaret jämfördes ruta för ruta.
- **Skatten:** periodiseringsfond, statlig skatt över brytpunkten och räntefördelning.
- **Datum och prognos.**
- **Bokslutskollen:** att svaret från både MCP och REST blir samma checklista.
- **Servern:** körs mot ett låtsas-Accounted. Testerna kontrollerar inloggningen med PKCE, att en felaktig inloggning stoppas, att nyckeln aldrig skickas tillbaka, att andra webbplatser stoppas och att alla anrop mot bokföringen är GET.

## Skärmbilder

| Bokslutskollen | Effekten | Mobil |
|---|---|---|
| ![](docs/bokslutskoll.png) | ![](docs/effekt.png) | ![](docs/mobil.png) |

## Filer

- `index.html`: hela sidan, med räknemotorn i `<script id="engine">`
- `server.js`: lokal server utan externa paket, som bara läser från Accounted
- `test.js`: testerna
- `start.cmd`: startar sidan på Windows
- `skills/arsskiftet/`: skillen, med en kopia av sidan som Claude kan publicera
- `docs/`: skärmbilder och film

## Licens

MIT, se [LICENSE](LICENSE). Årsskiftet är gjort för företag som bokför i Accounted, men inte av Accounted. Verktyget ger ingen skatterådgivning, så kontrollera alltid din deklaration.
