# Girasole 🌻
Paesaggio ASCII animato in 3D, con una collina e un girasole che segue il Sole. Nessuna dipendenza: solo HTML, CSS e JavaScript.

## Struttura
```
girasole/
├── index.html      struttura della pagina
├── manifest.webmanifest icone e impostazioni per l'installazione
├── assets/
│   ├── icons/      favicon e icone per la schermata Home
│   └── images/     immagine originale di Midori
├── css/style.css   stili
├── js/config.js    impostazioni (testi e data di sblocco) ← qui si personalizza
├── js/main.js      animazione e calcolo della posizione del Sole
└── README.md
```

## Provare in locale
Avvia il progetto in VS Code con l'estensione "Live Server" oppure pubblicalo su HTTPS. Il browser chiederà il permesso di usare la posizione: serve per calcolare il Sole e orientare il girasole. Il sito calcola la posizione del Sole nel browser e non invia le coordinate a un server.

## Icona e schermata Home
Il girasole è usato come favicon e icona per l'aggiunta alla schermata Home. Per installare il sito, aprilo da un indirizzo HTTPS e usa l'opzione del browser per aggiungerlo alla schermata Home.

## Personalizzare
In `js/config.js`:
- `phrase`: il testo che riempie i petali
- `intro`: la scritta digitata all'inizio
- `unlockAt`: es. `"2027-01-15T00:00:00"`; fino a quella data resta un bocciolo con il conto alla rovescia

## Seguimento del Sole
Il paesaggio usa posizione e ora del dispositivo per stimare azimut e altezza del Sole, aggiornandoli ogni minuto. L'ora locale viene mostrata accanto allo stato giorno, crepuscolo o notte. Di giorno il cielo sfuma dal blu all'oro, con nuvole ASCII; il Sole appare nella posizione calcolata e il girasole si orienta verso di lui. La corolla si apre e si richiude gradualmente con il passaggio tra alba, giorno e tramonto; la posizione del Sole viene mantenuta separata dal fiore. Di notte il bocciolo resta visibile, compaiono stelle e una Luna stilizzata. Sole, nuvole e Luna sono composti con glifi ASCII coerenti con il girasole. Il calcolo del Sole avviene nel browser e il sito non invia le coordinate a un server. La Luna è decorativa e non ne vengono calcolate fase o posizione astronomiche.

## Simulare un'ora
Per provare un orario senza cambiare l'orologio del computer, aggiungi `?ora=8` all'indirizzo del sito. Puoi usare un'ora intera da `0` a `23`, per esempio `?ora=7`, `?ora=12`, `?ora=18` o `?ora=22`. La simulazione mantiene la data e la posizione correnti, quindi serve comunque consentire la geolocalizzazione. Rimuovi `?ora=...` dall'indirizzo per tornare all'ora reale.

Per mostrare il pannello orario temporaneo, apri il sito con `?demo=1`. Il cursore permette di simulare ogni minuto della giornata; “Riproduci giornata” mostra in circa 24 secondi il passaggio da 00:00 a 23:59. “Ripristina ora reale” riattiva l'orologio del dispositivo. Il pannello è nascosto normalmente ed è solo uno strumento provvisorio di test da rimuovere prima della pubblicazione finale.

## Come si usa
Dopo la scritta iniziale, il paesaggio resta visibile e segue l'ora reale. Il girasole si orienta automaticamente e non può essere ruotato manualmente.
