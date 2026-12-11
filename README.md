# Schematic

Uno spazio di lavoro per progettare i flussi audio, video, rete e luci delle regie per eventi live. Ispirato al flusso di lavoro di [H2R Gear](https://h2rgear.com), con una propria interfaccia e una libreria condivisa su GitHub e personalizzabile nel progetto.

[Apri l’app su GitHub Pages](https://lorenzoapra.github.io/Schematic-Tool/)

## Lavorare su uno schema

1. Cerca un dispositivo nella libreria. Fai clic per aggiungerlo oppure trascinalo nella posizione desiderata.
2. Seleziona un’uscita e un ingresso. Puoi iniziare anche dall’ingresso; sono supportate le porte bidirezionali. Ogni porta accetta un solo cavo fisico. Per connettori diversi, come HDMI → SDI, l’editor aggiunge automaticamente un convertitore compatibile presente nella libreria del progetto e crea entrambi i cavi. Se manca un convertitore nella direzione richiesta, segnala il problema. L’intera operazione si annulla con **Annulla**.
3. Usa **Ordina per flusso** per disporre i dispositivi da sorgenti a destinazioni e ridurre gli incroci. Le retroazioni sono gestite come gruppi.
4. Per schemi affollati, attiva **Solo porte collegate**, filtra i segnali e seleziona un dispositivo o un cavo per evidenziarne le tratte. I percorsi ortogonali evitano gli ingombri dei dispositivi e riservano corsie separate ai cavi. Agli incroci un’interruzione del tratto inferiore rende distinguibili i collegamenti.
5. Consulta **Patch list** e **Materiali**, oppure esporta JSON, PNG, matrice PDF e liste CSV.

Per scrivere sui collegamenti, seleziona un cavo e premi la matita, fai doppio clic sul cavo o usa **Modifica testo** nella patch list. Il testo (massimo 200 caratteri) rimane visibile sullo schema, è cercabile nella patch list e viene incluso nel progetto, nella PNG, nel CSV e in un elenco aggiuntivo nel PDF. Sui tratti corti viene abbreviato: il dettaglio conserva sempre il testo completo. Salva un campo vuoto per rimuoverlo. Le modifiche sono annullabili e funzionano anche offline nell’app Mac.

L’inserimento automatico cerca un singolo dispositivo nelle categorie dei convertitori/adattatori o con un nome che lo identifichi come tale. Verifica ingresso, uscita, formato e categoria del segnale; non usa mixer o switch come convertitori. Le capacità effettive (risoluzione, frequenza, protocollo) vanno verificate sull’hardware.

**I dati vengono salvati automaticamente su questo browser.** Non sono sincronizzati tra browser o computer. Esporta il progetto JSON per conservarne una copia o trasferirlo. Le importazioni e le modifiche alla libreria sono annullabili. I progetti precedenti con formato `live-show-schematic-project`, versione 1, sono compatibili; i collegamenti a porte mancanti o incompatibili vengono rimossi durante il caricamento.

**Nuovo progetto** nella barra superiore permette di ripartire con titolo, descrizione e schema vuoti dopo una conferma. La libreria personalizzata resta disponibile; puoi recuperare il progetto precedente con **Annulla**.

Il tema chiaro/scuro segue automaticamente l’impostazione del dispositivo, anche quando cambia mentre l’app è aperta. La guida nell’app riepiloga i comandi. La libreria personalizzata resta nel progetto ed è inclusa nel file JSON.

Per fare zoom sullo schema puoi pizzicare con due dita sul trackpad, oppure tenere premuto Ctrl / ⌘ mentre scorri. Lo zoom segue il punto sotto il cursore; il normale scorrimento a due dita sposta l’area dello schema. Restano disponibili anche i pulsanti +, − e adatta allo schermo.

### Scorciatoie

| Azione                                           | Tasti                              |
| ------------------------------------------------ | ---------------------------------- |
| Annulla / ripristina                             | ⌘ o Ctrl + Z / Shift + Z           |
| Duplica il dispositivo selezionato               | ⌘ o Ctrl + D                       |
| Elimina il dispositivo o cavo selezionato        | Delete / Backspace                 |
| Annulla collegamento e selezione                 | Esc                                |
| Sposta dispositivo dall’intestazione focalizzata | Frecce; Shift per passi più grandi |

## Libreria condivisa su GitHub

Il catalogo centrale è [public/library.json](public/library.json). Modifica questo file sul ramo `master` per aggiornare automaticamente Web e app Mac 0.2.0 o successiva. Entrambe controllano gli aggiornamenti all’avvio, ogni cinque minuti e quando torna la connessione; senza Internet usano l’ultima copia valida.

Le modifiche fatte da **Gestisci libreria** restano nel progetto, vengono salvate ed esportate nel JSON e prevalgono sugli aggiornamenti centrali. Le definizioni necessarie ai cavi esistenti sono conservate. [Formato, aggiornamenti e personalizzazioni](docs/library.md).

## App per macOS

La versione Mac usa la stessa interfaccia e funziona interamente offline, senza installare Node.js. Richiede **macOS 13.3+**, su **Apple Silicon e Intel**. Sul sito, **App per Mac** offre il ZIP della release più recente quando è disponibile: aprilo e trascina Schematic su Applicazioni.

Il progetto viene salvato automaticamente sul Mac. Per trasferire uno schema tra browser e app usa **Esporta progetto** e **Apri progetto**.

Per compilare il pacchetto su un Mac con gli strumenti Xcode:

```sh
npm ci
npm run build:mac
```

Il pacchetto è in `release/Schematic-macOS-universal.zip`. [Compilazione, test, pubblicazione e firma Apple](docs/macos.md).

## Avvio locale per sviluppo

Richiede **Node.js 20.19+ oppure 22.12+** e npm. Consigliato Node 22 LTS o successivo.

```sh
npm ci
npm run dev
```

Apri [http://127.0.0.1:4173/](http://127.0.0.1:4173/).

Per un avvio in background, su macOS e Windows:

```sh
npm run start:all
npm run stop:all
```

Sono disponibili anche `scripts/starter-macos.command` e `scripts/stopper-macos.command`, e le controparti Windows `.cmd`. Il gestore controlla che il processo appartenga a questa repository prima di arrestarlo. Non arresta altri programmi in ascolto sulla stessa porta. Per un’altra porta imposta `SCHEMATIC_PORT` (ed eventualmente `SCHEMATIC_HOST`). I log locali sono in `.dev-server.log`.

## Verifiche

```sh
npm run check       # lint, test della logica e compilazione
npx playwright install chromium firefox webkit
npm run test:e2e    # test sul sito compilato, inclusi i percorsi GitHub Pages
npm run test:mac    # integrazione WKWebView, salvataggio e download nativi (solo Mac)
```

Per usare Chrome già installato: `PLAYWRIGHT_CHROME_CHANNEL=chrome npm run test:e2e`. Per salvare i browser di test in una cartella specifica, usa `PLAYWRIGHT_BROWSERS_PATH` sia nell’installazione sia nei test. I test coprono collegamenti, geometria, importazioni, annullamento, navigazione da tastiera, layout mobile, esportazioni e uno schema da 40 dispositivi. WebKit verifica il motore usato da Safari, senza sostituire un collaudo sulle singole versioni di Safari e iOS.

```sh
npm run build
npm run preview
```

L’anteprima compilata è su [http://127.0.0.1:4173/Schematic-Tool/](http://127.0.0.1:4173/Schematic-Tool/). Il percorso `/Schematic-Tool/` serve per GitHub Pages; lo sviluppo usa `/`.

## Pulizia locale

`npm run clean` rimuove cache Vite, build intermedie, risultati dei test e file temporanei di un server non attivo. Conserva dipendenze installate, sorgenti e pacchetto Mac in `release/`. I dati dei progetti sono salvati fuori dalle cartelle di build. Nessun file generato deve essere aggiunto al repository.

## Struttura

- `src/components`: interfaccia, schema, gestione libreria e documentazione operativa.
- `src/hooks`: cronologia, salvataggio e operazioni sul progetto.
- `src/lib/project.ts`: formato progetto, validazione dei file e migrazioni precedenti.
- `src/lib/layout.ts` e `routing.ts`: disposizione per flusso e ricerca dei percorsi dei cavi.
- `src/lib/export.ts`: esportazioni caricate solo quando richieste.
- `public/library.json`: catalogo centrale dispositivi e categorie per Web e Mac.
- `src/lib/library.ts`: aggiornamento automatico, cache e personalizzazioni del progetto.
- `src/data`: accesso al catalogo incluso, connettori e colori.
- `tests`: verifiche della logica e prove su Chromium, Firefox e WebKit.
- `macos`: app Swift, salvataggio su disco, finestre file e icona macOS.
- `scripts/build-macos.mjs`: compilazione dell’app universale e creazione dello ZIP.

### Limiti pratici

Il percorso dei cavi viene ricalcolato quando cambia la geometria. Dispositivi sovrapposti manualmente o schemi molto densi possono richiedere **Ordina per flusso** e qualche spostamento manuale. I percorsi non possono condividere tratti paralleli, comprese le uscite dalle porte. Se la disposizione delle macchine impedisce un percorso separato, l’editor segnala i cavi senza spazio: allontana le macchine o usa **Ordina per flusso**. I cavi restano nel progetto e nella patch list. La PNG rappresenta la vista corrente delle porte; il PDF contiene la matrice dei collegamenti. L’esportazione PNG adatta la risoluzione sui diagrammi grandi per rispettare i limiti dei canvas dei browser.

[Requisiti e compatibilità](docs/system-requirements.md)

Il pacchetto di sviluppo `@typescript-eslint/typescript-estree` usa una risoluzione esplicita di `minimatch` 11.0.1+ per includere la correzione dei pattern patologici. L’override può essere rimosso quando la dipendenza a monte adotta una versione corretta.
