# Biblioteka zdjęć z NAS-a

Travels pokazuje zdjęcia prosto z udziału na NAS-ie i **nie kopiuje oryginałów**.
Wiersz w `library_items` to wskaźnik na plik plus to, co odczytano raz przy
skanowaniu (data, aparat, GPS, rozmiar). Podgląd WebP powstaje z pliku na udziale
przy pierwszym wyświetleniu. Miniatury (480 px, ok. 20 kB) serwer zachowuje w
`<DATA_DIR>/cache/nas-thumbs`, w limicie `LIBRARY_THUMB_CACHE_MB` (domyślnie 400,
`0` = tylko RAM; najdawniej oglądane znikają pierwsze), więc raz obejrzany kafelek
nie budzi już NAS-a, także po restarcie. Większy podgląd do przeglądarki zdjęć
zostaje w RAM. Przeglądarka trzyma oba (ETag, `max-age` 7 dni); oryginał jest
strumieniowany z udziału. Folder `cache/` można w każdej chwili usunąć.

## Montowanie

Zamontuj udział na serwerze (np. przez `/etc/fstab`) albo użyj zwykłego folderu
i wskaż go w `.env`:

```bash
PHOTOS_DIR=/mnt/nas/Zdjecia
```

`docker-compose.yml` podłącza go do kontenera jako `/library`, tylko do odczytu.

Zdjęcia w kilku miejscach: dopisz je w `docker-compose.override.yml` obok
`docker-compose.yml` i wymień w `.env`:

```yaml
services:
  app:
    volumes:
      - /mnt/telefon:/library2:ro
```

```bash
LIBRARY_ROOTS=["/library","/library2"]
```

Każdy folder wskazany w ustawieniach musi leżeć pod jednym z `LIBRARY_ROOTS`
(domyślnie `/library`), więc ścieżka z formularza nie wyjdzie poza udział.

## Ustawienia

Panel → **Biblioteka NAS**: „Wskaż folder” (przeglądarka katalogów udziału),
„Skanuj”, „Dopasuj do podróży”. Zalecane jest dodanie osobno każdego aparatu
(`/library/Fotografia/DJI Air 3`, `…/Sony A7III` …) — pliki obok (tapety,
montaże, bazy digiKam) nie trafią wtedy do podróży.

## Skanowanie

Na żądanie (przycisk „Skanuj”; „Od nowa” czyta ponownie wszystko) albo według
harmonogramu: codziennie lub raz w tygodniu, około 3:00. Można go
przerwać w każdej chwili („Przerwij skanowanie”) — przerwany przebieg niczego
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
po każdym zapisie/usunięciu podróży). Plik, który nie pasuje do żadnej podróży,
nie jest nigdzie pokazywany: ani w galerii, ani na mapie, ani w edytorze i
podpowiedziach. Zostaje tylko w indeksie, więc pojawi się sam, gdy dodasz podróż
z jego datą. Zdjęcia bez GPS są w galerii i w podróży,
ale nie na mapie. Współrzędne nadane ręcznie (modal zdjęcia albo Edytor zdjęć
→ zaznacz → lokalizacja) mają `gps_source='manual'` i przetrwają każdy skan.
Plik na NAS-ie nigdy nie jest modyfikowany.

## Immich

Panel → **Biblioteka** (albo **Konto** osoby bez uprawnień administratora) →
„Podłącz serwer”: adres Immich i klucz API z uprawnieniami `asset.read`,
`asset.view` i `asset.download`. Klucz jest zapisany zaszyfrowany.

Aplikacja niczego nie kopiuje. Pyta Immich o zdjęcia z dni podróży, pomija
zrobione ponad 200 km od wszystkich miejsc tej podróży i te, które widzi już
w folderach (ta sama nazwa i rozmiar). Nowe zdjęcia sprawdza co 6 godzin.
Zdjęcie usunięte w Immich znika też tutaj. Błąd połączenia niczego nie usuwa.
