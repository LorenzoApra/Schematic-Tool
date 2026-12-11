# Libreria condivisa

Il catalogo centrale è [public/library.json](../public/library.json). È l’unica sorgente dei dispositivi e delle categorie per la versione Web e l’app Mac. Per modificarlo permanentemente, modifica questo file su GitHub e salva sul ramo `master`.

## Aggiornamenti automatici

Entrambe le versioni controllano il file su `raw.githubusercontent.com` all’avvio, ogni cinque minuti e al ritorno della connessione. **Gestisci libreria → Aggiorna libreria** legge la revisione corrente tramite l’API GitHub, evitando il ritardo della cache del catalogo raw. Se il file JSON non è valido, l’app lo segnala e conserva la libreria precedente. Anche il controllo automatico prova l’API quando la copia raw non è leggibile. Il sito viene anche ricompilato dalla pipeline Pages quando cambia il repository; l’app Mac già aggiornata alla versione 0.2.0 o successiva riceve il catalogo senza reinstallazione.

L’editor parte subito con la copia inclusa nella compilazione o con l’ultima copia valida scaricata. Se GitHub non risponde, la connessione manca o il file è invalido, conserva la libreria disponibile e mostra lo stato offline. Un file di libreria può contenere al massimo 3.000 dispositivi, 1.000 categorie, 2.000 porte per dispositivo e 5 MB complessivi.

Nel browser la cache usa la chiave `schematic-shared-library-v1`. Sul Mac è `~/Library/Application Support/io.github.lorenzoapra.schematic-tool/library-cache.json`, separata dal progetto. Il bridge nativo scarica soltanto l’indirizzo fisso del catalogo, senza aprire l’editor a navigazioni remote.

## Modifiche temporanee nel progetto

**Gestisci libreria** continua a permettere di aggiungere, modificare o rimuovere categorie, dispositivi e porte. Queste modifiche sono salvate automaticamente nel progetto e incluse nel JSON esportato. Non modificano il file centrale su GitHub.

Ogni progetto conserva la libreria effettiva e una copia del catalogo condiviso di riferimento nel campo `library`. Al successivo aggiornamento:

- I dispositivi e le categorie non personalizzati ricevono i nuovi dati.
- Un dispositivo personalizzato conserva l’intera definizione del progetto, comprese le porte. Per una categoria personalizzata resta il nome del progetto.
- Le eliminazioni effettuate nel progetto restano valide e i dispositivi creati nel progetto restano disponibili.
- Se il catalogo rimuove un dispositivo usato nello schema, il progetto lo conserva. Se cambia una porta rendendo invalido un cavo esistente, il progetto conserva le definizioni coinvolte.

Il progetto esportato resta autonomo e può essere trasferito fra Web e Mac. Gli aggiornamenti della libreria non aggiungono passaggi alla cronologia; annullamento e ripristino conservano le personalizzazioni. **Nuovo progetto** mantiene la libreria corrente, come nelle versioni precedenti. **Ripristina libreria** elimina le personalizzazioni e svuota lo schema, dopo conferma; l’operazione è annullabile.

I progetti precedenti senza il campo `library` sono compatibili: la migrazione confronta il contenuto con il catalogo incluso nell’app e conserva le differenze come personalizzazioni. Per definizioni vecchie non distinguibili da modifiche manuali prevale la conservazione del progetto.

## Formato del file su GitHub

```json
{
  "format": "schematic-device-library",
  "version": 1,
  "categories": [{ "id": "telecamere", "label": "Telecamere" }],
  "deviceList": [
    {
      "id": "camera-example",
      "name": "Camera esempio",
      "category": "telecamere",
      "inputs": [],
      "outputs": [
        {
          "id": "sdi-out",
          "label": "SDI Out",
          "kind": "output",
          "connectorCategory": "video",
          "connectorType": "SDI"
        }
      ]
    }
  ]
}
```

Mantieni gli ID esistenti quando rinomini dispositivi, categorie o porte: i progetti li usano come riferimenti. Ogni dispositivo deve appartenere a una categoria presente. Le direzioni ammesse sono `input`, `output` e `bidirectional`; le categorie dei connettori sono `video`, `audio`, `network`, `lighting` e `power`. Le porte `input` vanno in `inputs`, le `output` in `outputs`; le bidirezionali possono stare in uno dei due elenchi. Il numero `version` descrive il formato: resta `1` quando modifichi i contenuti del catalogo.

Esegui `npm run check` prima di inviare modifiche. I test validano il catalogo e verificano aggiornamento, cache, importazione ed esportazione, conservazione delle personalizzazioni e dei collegamenti.
