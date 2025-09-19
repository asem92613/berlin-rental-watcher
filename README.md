Berlin Rental Watcher v2

- Ergebnisliste im Frontend mit Titel, Anbieter, Bezirk/Ort, Preis, Zimmer, Fläche, Link
- 30s Polling
- E-Mail-Benachrichtigung via SMTP
- Bezirke als Multi-Select (Berlin-Bezirke)

Ablauf
1. Node 18+ installieren
2. `.env` aus `.env.example` anlegen und SMTP-Daten eintragen (optional)
3. `npm install`
4. `npm start`
5. Browser: http://localhost:3000

Hinweise
- Provider-Selektoren sind generisch; bitte je Anbieter prüfen/feintunen.
- Achte auf AGB/robots der Anbieter und nutze wenn möglich offizielle APIs/Feeds.# berlin-rental-watcher
