<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo/banner-dark.svg">
    <img src="assets/logo/banner.svg" alt="Server Card" width="520">
  </picture>
</p>

# Server Card

Eine kompakte Home-Assistant-Karte für Server: einen Hypervisor (z. B. Proxmox) mit seinen Gästen oder ein NAS mit Laufwerken und Volumes. Die wichtigsten Werte stehen in wenigen Zeilen, Details lassen sich bereichsweise aufklappen.

<img src="docs/vorschau.png" width="100%" alt="Vorschau Hypervisor und NAS">

## Funktionen

- Kopfzeile mit Status, Laufzeit, Temperatur, Backup-Alter und Update-Hinweis; Warnsymbole erscheinen nur bei Problemen (wenig RAM frei, Speicher fast voll, Backup zu alt, Laufwerk auffällig)
- CPU- und RAM-Zeile; beim Hypervisor zeigt der RAM-Balken je laufendem Gast ein Segment in dessen Farbe
- Verlauf für CPU, RAM, Temperatur und Netzwerk mit einstellbarem Zeitraum (Standard 24 h), eigene Diagramme ohne weitere Karten; Tippen oder Ziehen im Diagramm zeigt die Werte an dieser Stelle
- Alle Verläufe mit Zeitauswahl (frei, 1 Monat, 7 Tage, 1 Tag, 1 Stunde) und Zoom: zwei Finger bzw. Strg + Mausrad, ein Slider verschiebt den Ausschnitt, × hebt den Zoom auf; CPU, RAM und Temperatur zoomen gemeinsam. Tippen auf die Legende blendet einzelne Linien aus
- Beim Hypervisor zeigt der RAM-Verlauf je Gast eine gestapelte Fläche in dessen Farbe, dazu den Rest des Hosts
- Meldungszeile (z. B. ein `input_text` einer Automation), Tippen zeigt die letzten Meldungen
- Netzwerk: Live-Zeilen mit Minikurve, Einheiten werden automatisch umgerechnet (z. B. kB/s → Mbit/s), Verlauf mit getrennten y-Achsen
- Gäste: genutzter RAM und Maximalbelegung mit Überbuchung, Zeile je Gast mit CPU, genutztem RAM, Limit und was davon frei ist; ausgeschaltete Gäste stehen gesammelt in einer Zeile; Tippen öffnet Starten, Herunterfahren (nur VM), Neustart und Stoppen mit Rückfrage
- RAM-Wächter direkt bei den Gästen: wie viel RAM bis zum Stopp bleibt, Nummer der Stufe am Gast, welche Gäste gerade pausiert oder bis zum Folgetag gesperrt sind
- Netzwerk-Typ für Router bzw. Gateway: Durchsatz, verbundene Geräte je WLAN, Tabelle der Netzwerkgeräte mit CPU, Speicher, Laufzeit und Update-Hinweis
- Laufwerke: Tabelle mit Status, Temperatur, Sektoren und Restlebensdauer; Temperaturverlauf je Laufwerk oder für alle
- Speicher: Balken mit belegt/gesamt (GB bzw. TB) und Prozent
- Lüfter-Pop-up (Auswahl-Entität, aktiver Modus hervorgehoben, Umschalten mit Rückfrage) und Energie-Pop-up (Neustart/Aus mit Rückfrage)
- Auf-/Zu-Zustand wahlweise nur im Browser oder in `input_boolean`-Helfern (gilt dann auf allen Geräten)
- Tippen auf die Kopfzeile klappt die ganze Karte auf und zu, langes Drücken öffnet die Weboberfläche
- Symbol der Kopfzeile aus den [Smart-Home-Icons](https://github.com/LinnFidelius/smart-home-icons) in sieben Formen oder aus Home Assistant; ohne installierte Smart-Home-Icons erscheint ein Symbol von Home Assistant
- Kurzname je Eintrag mit selbst gesetztem Zeilenumbruch, lange Namen stehen zweizeilig
- Helles und dunkles Design getrennt abgestimmt
- Läuft in jedem Dashboard, auch in Strategie-Dashboards, weil keine Vorlagen in der Dashboard-Konfiguration nötig sind
- Grafischer Editor mit Reitern, Farbauswahl und Verschieben per Griff; Gäste lassen sich automatisch suchen

Alle Bereiche erscheinen nur, wenn sie konfiguriert sind. Der Typ (`hypervisor`, `nas` oder `gateway`) legt nur Standard-Symbol und -Titel fest; jeder Bereich ist bei allen Typen nutzbar.

## Installation über den Marketplace

Ab Home Assistant 2026.11 (vorher HACS):

1. Einstellungen → Marketplace → „Über Link hinzufügen“
2. Repository: `https://github.com/LinnFidelius/server-card`, Typ: Dashboard
3. „Server Card“ installieren und die App neu laden
4. Karte hinzufügen → „Server“

Mit HACS vor 2026.11 genauso über „Benutzerdefinierte Repositories“.

## Updates

Neue Versionen erscheinen als GitHub-Release. Der Marketplace zeigt sie als Update an; nach dem Aktualisieren die App bzw. den Browser neu laden.

## Beispiel: Hypervisor (Proxmox)

Die Gäste-Entitäten werden aus Kennung + Endung gebildet. Die Standard-Endungen passen zur Proxmox-Integration mit deutschen Entitätsnamen (`sensor.<kennung>_status`, `_cpu_auslastung`, `_arbeitsspeicher_auslastung_2`, `_maximale_arbeitsspeicher_auslastung`, `_betriebszeit`, `button.<kennung>_starten` …) und lassen sich unter `guests.suffixes` anpassen.

```yaml
type: custom:server-card
kind: hypervisor
name: Proxmox
url: https://proxmox.local:8006
host:
  status_entity: sensor.pve_status
  uptime_entity: sensor.pve_betriebszeit
  backup_entity: sensor.pve_letztes_backup
  backup_problem_entity: binary_sensor.pve_backup_status
  cpu_entity: sensor.pve_cpu_auslastung
  ram_used_entity: sensor.pve_arbeitsspeicher_auslastung
  ram_total_entity: sensor.pve_maximale_arbeitsspeicher_auslastung
  ram_percent_entity: sensor.pve_arbeitsspeicher_auslastung_2
message:
  entity: input_text.ram_meldung
guests:
  reserve: 3.5            # GB für den Host, nur wenn der belegte RAM nicht gemessen wird
  footer: "Abschaltreihenfolge: VM B → CT C"
  items:
    - { key: vm_a, id: 100, name: VM A }
    - { key: ct_c, id: 200, name: CT C, color: "#C6E0B4" }
storage:
  items:
    - name: local-zfs
      entity: sensor.storage_local_zfs_speicherauslastung_in_prozent
      used_entity: sensor.storage_local_zfs_belegter_speicherplatz
      total_entity: sensor.storage_local_zfs_gesamter_speicherplatz
```

## Beispiel: NAS

```yaml
type: custom:server-card
kind: nas
name: NAS
url: https://nas.local:5001
host:
  temperature_entity: sensor.nas_temperatur
  uptime_entity: sensor.nas_letzter_start
  update_entity: update.nas_dsm_update
  cpu_entity: sensor.nas_cpu_auslastung_gesamt
  ram_total_entity: sensor.nas_speicher_gesamt_real
  ram_free_entity: sensor.nas_speicher_verfugbar_real
  ram_percent_entity: sensor.nas_speichernutzung_real
controls:
  fan_entity: select.nas_lufterdrehzahl_modus
  restart_entity: button.nas_reboot
  shutdown_entity: button.nas_shutdown
network:
  unit: Mbit/s
  items:
    - { entity: sensor.nas_download_durchsatz, name: Download }
    - { entity: sensor.nas_upload_durchsatz, name: Upload }
drives:
  items:
    - name: Laufwerk 1
      status_entity: sensor.nas_drive_1_status
      temperature_entity: sensor.nas_drive_1_temperatur
      sectors_entity: binary_sensor.nas_drive_1_max_fehlerhafte_sektoren_uberschritten
      life_entity: binary_sensor.nas_drive_1_unterhalb_der_mindestrestlebensdauer
storage:
  items:
    - name: Volume 1
      entity: sensor.nas_volume_1_volume_nutzung
      used_entity: sensor.nas_volume_1_belegter_speicherplatz
      total_entity: sensor.nas_volume_1_gesamtgrosse
```

## Beispiel: Netzwerk

```yaml
type: custom:server-card
kind: gateway
name: Netzwerk
host:
  status_entity: sensor.gateway_zustand
  uptime_entity: sensor.gateway_betriebszeit
  temperature_entity: sensor.gateway_cpu_temperatur
  cpu_entity: sensor.gateway_cpu_auslastung
  ram_percent_entity: sensor.gateway_speicherauslastung
wifi:
  items:
    - { name: Zuhause, clients_entity: sensor.wlan_zuhause_clients }
devices:
  items:
    - name: Switch
      status_entity: sensor.switch_zustand
      cpu_entity: sensor.switch_cpu_auslastung
      ram_entity: sensor.switch_speicherauslastung
      uptime_entity: sensor.switch_betriebszeit
```

## Sensor für den RAM-Wächter

Die Karte liest einen Sensor, den ein eigenes Skript auf dem Hypervisor regelmäßig füllt, z. B. über einen Webhook und einen Template-Sensor. Attribute:

| Attribut | Bedeutung |
|---|---|
| `geprueft` | Zeitpunkt der letzten Prüfung (ISO); nach 5 Minuten ohne Meldung zeigt die Karte „meldet sich nicht“ |
| `frei_gb`, `schwelle_gb` | freier RAM und Grenze, unter der pausiert wird |
| `version` | Version des Skripts (optional) |
| `stufen` | Liste in der Reihenfolge des Pausierens: `name`, `ab_gb` (startet wieder ab so viel freiem RAM), `status` (`laeuft`, `gestoppt`, `gesperrt`, `aus`), `seit` (ISO), optional `id` (Nummer des Gastes) |

Eine Stufe gehört zu dem Gast mit gleicher Nummer oder gleichem Namen (Zusätze in Klammern zählen nicht). Weichen die Namen ab, lässt sich die Stufe im Editor beim Gast auswählen (`stage`).

## Alle Optionen

| Option | Standard | Beschreibung |
|---|---|---|
| `kind` | `hypervisor` | `hypervisor`, `nas` oder `gateway` (Standard-Symbol und -Titel) |
| `name`, `icon` | je Typ | Titel und Symbol (`shi:…` oder `mdi:…`) |
| `icon_style` | `3d-frei` | Form der Smart-Home-Icons: `3d-frei`, `3d`, `2d-frei`, `2d`, `icon-frei`, `icon`, `linie` |
| `show_icons` | `true` | Symbol in der Kopfzeile |
| `url` | – | Weboberfläche für langes Drücken auf die Kopfzeile |
| `history_hours` | `24` | Zeitraum der Verläufe in Stunden |
| `show_history` | `true` | Abschnitt „Verlauf“ für CPU/RAM; `false` blendet ihn ganz aus |
| `state_storage` | `browser` | `browser` oder `helper` (Auf-/Zu-Zustand in den Helfern unter `helpers`) |
| `host.*` | – | `status_entity`, `online_state`, `uptime_entity` (Zeitstempel oder Dauer), `temperature_entity`, `update_entity`, `backup_entity`, `backup_problem_entity`, `cpu_entity`, `ram_used_entity`, `ram_free_entity`, `ram_total_entity`, `ram_total` (fester Wert in GB), `ram_percent_entity`, `ram_chart_max` (Obergrenze der RAM-Achse im Verlauf in GB, 0 = automatisch auf die nächste durch 4 teilbare Zahl) |
| `message` | – | `entity`, `hours` (Zeitraum im Pop-up, Standard 168), `position` (`values` unter CPU/RAM oder `guests` am Ende des Bereichs Gäste) |
| `controls` | – | `fan_entity`, `restart_entity`, `shutdown_entity` |
| `network` | – | `unit` (Standard `Mbit/s`), `dual_axis` (Standard `true`), `mini_hours` (Standard 1), `items` mit `entity`, `name`, `short`, `symbol` (Kürzel in der Kurzinfo, bei zwei Linien automatisch ↓ und ↑), `color` |
| `guests` | – | `reserve` (GB für den Host in der Maximalbelegung; zählt nur, wenn der belegte RAM nicht gemessen wird, sonst gilt die tatsächliche Belegung), `footer`, `running_state` (Standard `running`), `suffixes`, `items` mit `key`, `id`, `name`, `short`, `color`, `kind` (`vm`/`ct`, sonst automatisch), `stage` (Name der Stufe beim RAM-Wächter, sonst automatisch) |
| `drives` | – | `ok_states` (Standard `normal, initialized, ok, healthy`), `items` mit `name`, `short`, `status_entity`, `temperature_entity`, `sectors_entity`, `life_entity` |
| `storage` | – | `items` mit `name`, `short`, `entity` (Prozent), `used_entity`, `total_entity` |
| `watcher` | – | `entity` (Sensor des RAM-Wächters, siehe unten), `name` (Standard `RAM-Wächter`) |
| `wifi` | – | `items` mit `name`, `short`, `clients_entity` (Anzahl verbundener Geräte), `color` |
| `devices` | – | `items` mit `name`, `short`, `status_entity`, `cpu_entity`, `ram_entity`, `uptime_entity`, `update_entity` |
| `helpers` | – | `card` (ganze Karte), `history`, `network`, `guests`, `drives`, `storage`, `watcher`, `wifi`, `devices` (`input_boolean`) |
| `thresholds` | siehe Editor | `ram_free_warn` 4, `ram_free_crit` 2 (GB), `cpu_warn` 75, `cpu_crit` 90, `storage_warn` 85, `storage_crit` 95, `guest_cpu_warn` 90, `guest_ram_warn` 90, `guest_ram_crit` 95 (%), `backup_max_age` 26 (h), `drive_temp_warn` 55 (°C) |

`short` ist der Kurzname in der Karte; ein `|` setzt den Zeilenumbruch, z. B. `Medien|server`.

Größen werden anhand der Einheit der Entität in GB umgerechnet (MB, GiB, TB …) und wie in Home Assistant angezeigt.

## Weitere Karten dieser Reihe

- [Shutter Plan](https://github.com/LinnFidelius/shutter-plan): Rollläden nach Sonne und Zeitfenster
- [Plug Card](https://github.com/LinnFidelius/plug-card): Steckdosen mit Leistung, Schalter und Verlauf
- [Energiefluss Card](https://github.com/LinnFidelius/energiefluss-card): Energiefluss im SMA-Stil
- [Room Climate Card](https://github.com/LinnFidelius/room-climate-card): Raumklima nach Stockwerken
- [Smart-Home-Icons](https://github.com/LinnFidelius/smart-home-icons): Symbole im einheitlichen Stil

## Hinweise

- Code und Texte dieses Projekts wurden mit Claude (KI von Anthropic) erstellt und vom Betreiber des Repositorys geprüft und getestet.
- Privates Hobbyprojekt ohne Gewähr und ohne Support-Zusage. Nutzung auf eigene Verantwortung.
- Kein offizielles Home-Assistant-Projekt und mit keinem Hersteller verbunden.
- Die Karte liest Werte aus Home Assistant, ruft auf Tippen die dort vorhandenen Dienste auf und sendet keine Daten nach außen.

## Lizenz

MIT, siehe [LICENSE](LICENSE).
