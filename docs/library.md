# Biblioteka zdjęć z NAS-a

Travels pokazuje zdjęcia prosto z udziału na NAS-ie — **niczego nie kopiuje**,
ani oryginałów, ani podglądów. Wiersz w `library_items` to wskaźnik na plik plus
to, co odczytano raz przy skanowaniu (data, aparat, GPS, rozmiar). Podgląd WebP
powstaje z pliku na udziale w chwili wyświetlenia, trzymany jest tylko w małej
pamięci podręcznej w RAM i w przeglądarce (ETag, `max-age` 7 dni); oryginał jest
strumieniowany z udziału.

## Montowanie

Na hoście `debian-docker` udział `//192.168.10.74/Public` jest w `/etc/fstab`
(CIFS, gość, `x-systemd.automount`) pod `/mnt/nas-public`. Kontener backendu
dostaje folder `Fotografia` tylko do odczytu:

```yaml
# docker-compose.override.yml
- /mnt/nas-public/Fotografia:/library/Fotografia:ro
```

Każdy folder wskazany w ustawieniach musi leżeć pod jednym z `LIBRARY_ROOTS`
(domyślnie `/library`), więc ścieżka z formularza nie wyjdzie poza udział.

## Ustawienia

Panel → **Biblioteka NAS**: „Wskaż folder” (przeglądarka katalogów udziału),
„Skanuj”, „Dopasuj do podróży”. Zalecane jest dodanie osobno każdego aparatu
(`/library/Fotografia/DJI Air 3`, `…/Sony A7III` …) — pliki obok (tapety,
montaże, bazy digiKam) nie trafią wtedy do podróży.

## Skanowanie

Tylko na żądanie (przycisk „Skanuj”; „Od nowa” czyta ponownie wszystko) i do
przerwania w każdej chwili („Przerwij skanowanie”) — przerwany przebieg niczego
nie usuwa. Skan jest przyrostowy (rozmiar + mtime + wersja reguł `INDEX_REV`).

Użytkownik wskazuje tylko foldery; układ jest interpretowany taki, jaki jest:

| ścieżka pod aparatem | data |
|---|---|
| `2024/07 - Lipiec/02/plik` | 2024-07-02 (z folderu) |
| `2015/01 - Styczeń/1/plik`, `…/31 Studniówka/plik` | dzień bez zera i z opisem |
| `2019/05 - Maj/12/[Developed]/plik` | podfoldery dziedziczą dzień |
| `2025/09 - Wrzesień/plik` | miesiąc z folderu, dzień z pliku, jeśli pasuje |
| `Ryju/DJI_20240702….jpg` | brak daty w folderach → z nazwy pliku |
| `podróż kanada-usa/DSC….jpg` | brak w folderach i nazwie → EXIF, potem mtime |

**Folder wygrywa** z datą w nazwie i w EXIF; z pliku bierze się tylko godzina
(gdy jego data zgadza się z folderem), żeby ujęcia z jednego dnia szły po kolei.
Aparat: wskazany folder (np. `Sony A7III`), także dla podfolderów bez daty; przy
wskazaniu folderu z wieloma aparatami — folder nad folderem roku. RAW-y są
pomijane; folder, który nagle jest pusty, traktowany jest jak odmontowany udział.

## Podróże, mapa, GPS

Plik trafia do podróży, której daty obejmują dzień zdjęcia (ponowne dopasowanie
po każdym zapisie/usunięciu podróży). Zdjęcia bez GPS są w galerii i w podróży,
ale nie na mapie. Współrzędne nadane ręcznie (modal zdjęcia albo Edytor zdjęć
→ zaznacz → lokalizacja) mają `gps_source='manual'` i przetrwają każdy skan.
Plik na NAS-ie nigdy nie jest modyfikowany.
