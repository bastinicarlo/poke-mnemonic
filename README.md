# Poké Mnemonic

Una Progressive Web App mobile-first per associare un numero di Pokédex a una parola mnemonica e studiarla con flashcard.

## Funzionalità

- generazione automatica di parole fonetiche partendo da un numero
- associazione a Pokémon con sprite reali da PokéAPI
- salvataggio delle parole personalizzate e dei progressi sul dispositivo, con richiesta al browser di proteggere i dati dalla rimozione automatica
- studio in ordine casuale, in gruppi di 50, per generazione o per intervallo Pokédex personalizzato
- possibilità di interrompere una sessione di studio in qualsiasi momento
- ripetizione delle risposte errate nella stessa sessione finché non vengono ricordate; le carte valutate Difficile vengono riproposte una volta, mentre Giusta e Facile non vengono duplicate
- l’uso dell’aiuto limita la valutazione a Difficile e aggiunge una ripetizione nella sessione
- riepilogo dei progressi totali e per generazione
- aiuto facoltativo tramite parola mnemonica e soluzione rivelata solo su richiesta
- modifica e salvataggio della parola mnemonica direttamente dalla scheda di studio, con parole consigliate selezionabili
- esportazione in JSON di tutte le parole personalizzate, incluse quelle scelte tra i suggerimenti
- importazione delle parole da un file esportato, ad esempio da un altro dispositivo, senza toccare le altre parole e i progressi
- installabile come app sul dispositivo

## Esecuzione locale

Apri un server statico nella cartella del progetto:

```bash
cd D:\PokeMnemonic
python -m http.server 8000
```

Quindi apri il browser all'indirizzo:

```text
http://localhost:8000
```

## Struttura

- `index.html` – vista principale
- `styles.css` – layout mobile-first
- `app.js` – logica di generazione, persistenza e flashcards
- `pokemon-names.json` – nomi inglesi e italiani ufficiali delle 1025 specie
- `mnemonic-words.json` – parole italiane di dizionario indicizzate per codice fonetico
- `THIRD_PARTY_NOTICES.md` – attribuzione e licenza delle liste di parole italiane
- `sw.js` – service worker per PWA offline
- `manifest.webmanifest` – installazione app

I nomi provengono dai dati localizzati di [PokéAPI](https://github.com/PokeAPI/pokeapi). Quando il nome italiano differisce da quello inglese, l'app mostra entrambi, ad esempio `Raging Bolt (Furiatonante)`.

Le parole suggerite provengono dalle liste italiane comuni di [napolux/paroleitaliane](https://github.com/napolux/paroleitaliane); vengono proposte solo se la codifica fonetica corrisponde esattamente al numero.

Parole personalizzate e progressi sono salvati nello `localStorage` del browser. Dopo il salvataggio di una parola, l'app chiede al browser la persistenza dello spazio del sito per ridurre il rischio che venga cancellato automaticamente. I dati restano legati a quel browser e dispositivo: non si sincronizzano tra dispositivi e possono comunque essere eliminati cancellando i dati del sito o il profilo del browser.

## Parole nel widget Android

Il widget legge le parole pubblicate con il sito, non quelle salvate nel browser. Per aggiornarle:

1. apri il sito nel browser in cui hai scelto le parole e premi «Esporta parole»;
2. copia il file `custom-words.json` nella cartella principale del progetto, sostituendo quello precedente;
3. esegui commit e push su GitHub.

Il widget riceve le parole al successivo aggiornamento. Per i numeri senza parola personalizzata usa il primo suggerimento di `mnemonic-words.json`. Il file pubblicato è visibile a chiunque.

## Note

Il generatore propone solo parole trovate nel lessico italiano e con una corrispondenza fonetica esatta. Se non trova una parola per un numero, non ne inventa una: puoi inserirne una personalizzata. La tabella «Generatore completo» si aggiorna subito dopo aver salvato una parola.
