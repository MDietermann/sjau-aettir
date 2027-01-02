# Für Server-Betreiber

Der Server braucht das Serverpack in derselben Version, die auch die Spieler haben. Die Spieler aktualisieren sich von selbst, **der Server nicht**. Aktualisiert ihn deshalb, sobald eine neue Version erscheint. Im Serverpack liegt eine ausführliche Anleitung (SERVER-ANLEITUNG.txt).

## Voraussetzungen

- Java 21 und NeoForge 21.1.268 für Minecraft 1.21.1
- Genug Arbeitsspeicher, zum Beispiel `-Xmx6G` in `user_jvm_args.txt`
- Für den Sprachchat zusätzlich der UDP-Port 24454

`server-starten.bat` lädt beim ersten Start vier Mods direkt von ihren Autoren und startet danach den Server.

## Aktualisieren

1. Beende den Server mit `stop`.
2. Kopiere den Ordner `world` als Sicherung an einen anderen Ort.
3. Lösche im Ordner `mods` jede Datei, die mit `modpackfixes-` beginnt, und sonst nichts. Vikings, FTB Quests, FTB Library und FTB Teams sind nicht im Serverpack und müssen dort bleiben. Kommst du von einer Version vor 0.25.0, lies die Anleitung im Serverpack.
4. Entpacke das neue Serverpack in den Ordner und erlaube das Überschreiben.
5. Starte `server-starten.bat`, auf einem gemieteten Server wie gewohnt im Panel.

## Das End zurücksetzen

Das ist einmal nötig, wenn die Welt älter als Version 0.24.0 ist. **Alles, was im End gebaut oder gelagert wurde, ist danach weg.** Holt es vorher heraus.

1. Starte bei beendetem Server `end-zuruecksetzen.bat`. Das alte End wird verschoben, nicht gelöscht.
2. Starte den Server und geh als Operator ins End.
3. Gib dort `/end_island reset` ein. Ohne diesen Befehl fehlen Drache und Rückweg.

## Befehle für Operatoren

| Befehl | Wirkung |
|---|---|
| `/adminrole <Spieler> on` | Der Spieler kann die Mods aller Sippen benutzen und behält die eigene |
| `/adminrole <Spieler> off` | Nimmt die Rolle wieder weg |
| `/mastery <Spieler> <Rang>` | Setzt den Meisterschaftsrang, zum Beispiel für ältere Charaktere |
| `/characters list` | Zeigt alle Konten mit ihren Charakteren, gelöschte mit `[x]` |
| `/characters restore <Name>` | Holt einen gelöschten Charakter zurück, auch wenn der Spieler offline ist |

Für `/adminrole` und `/mastery` muss der Spieler online sein. Beide gelten nur für den Charakter, der gerade gespielt wird. Die Admin-Rolle öffnet die gesperrten Mods, aber nicht die Fähigkeiten und Questkapitel anderer Sippen.

## Charaktere

Jeder Spieler kann [mehrere Charaktere](einstieg.md#mehrere-charaktere) haben. Operatorrechte, Bann und Whitelist gehören zum Konto und gelten für alle seine Charaktere. Welcher Charakter wem gehört, steht im Weltordner in `modpack_characters.json`. Sichert diese Datei mit und löscht sie nicht.

Mehr oder weniger als sieben Charaktere erlaubt ihr mit der Datei `config/modpack_characters.json` und dem Inhalt `{"maxCharacters": 7}`. Danach den Server neu starten.

Nachrichten im Chat sind nicht mehr von Mojang signiert, weil ein Charakter kein eigenes Konto ist. Das Spiel weist beim Betreten darauf hin. Die Anmeldung prüft Mojang weiterhin.

## Tempo

Neues Land zu erzeugen ist mit diesem Pack die meiste Arbeit für den Server. Wenn es beim Erkunden ruckelt, hilft eine kleinere Sichtweite in `server.properties`.

---

[Zur Startseite der Wiki](index.md)
