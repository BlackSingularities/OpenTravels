# Biblioteka zdjęć z NAS-a

Travels czyta zdjęcia bezpośrednio z udziału na NAS-ie — **niczego nie kopiuje**.
Wiersz w `library_items` to wskaźnik na plik plus metadane odczytane raz przy
skanowaniu (data, aparat, GPS, rozmiar). Lokalnie zapisywane są wyłącznie
miniatury WebP (`persist/library_thumbs`).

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

- przyrostowe (rozmiar + mtime), w tle, co 6 h automatycznie i na żądanie;
- data: EXIF `DateTimeOriginal` → ścieżka `RRRR/MM - Miesiąc/DD` lub data w
  nazwie pliku (`DJI_20240702…`) → mtime pliku;
- aparat: pierwszy podfolder pod wskazanym folderem albo nazwa folderu;
- RAW-y (`.ARW`, `.NEF`, `.DNG`…) są liczone i pomijane;
- folder, który nagle jest pusty, a miał pliki, jest traktowany jak
  odmontowany udział — indeks zostaje.

## Podróże, mapa, GPS

Plik trafia do podróży, której daty obejmują dzień zdjęcia (ponowne dopasowanie
po każdym zapisie/usunięciu podróży). Zdjęcia bez GPS są w galerii i w podróży,
ale nie na mapie. Współrzędne nadane ręcznie (modal zdjęcia albo Edytor zdjęć
→ zaznacz → lokalizacja) mają `gps_source='manual'` i przetrwają każdy skan.
Plik na NAS-ie nigdy nie jest modyfikowany.
