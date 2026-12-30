# Marquee

![The Marquee Video storefront at night, with its sign lit up](docs/storefront.jpg)

Your own films, series, music, games, comics and magazines in one place, with a 1990s video store you can walk around.

Marquee runs on your computer, in your browser. There is no account, no subscription and no tracking. **It comes with no films, music, games or artwork.** It shows what is already in your folders.

- **Films and series** with posters, plots, cast and scores. They play in the browser, or in VLC.
- **Music** with artist photos, categories, playlists, DJ sets and a visualizer.
- **A walkable store** stocked with your collection: film aisles, an arcade with original mini games, a games wing, comics and magazine racks, a record shop, and a hallway of screening rooms: 1980s, 1990s and 2000s bedrooms, a den, a drive-in, a big dome and a planetarium.
- **Game booths** that run your own NES, SNES, Genesis, PlayStation, Nintendo 64 and Game Boy files.

Have a look at the [showcase page](https://opensourcestudios.github.io/marquee/), where you can turn over a case, play the arcade and read a comic.

## A look around

https://github.com/user-attachments/assets/ee192ba8-8cf0-44f2-a364-455f9ea9eb6a

<table>
  <tr>
    <td width="50%"><img src="docs/cabinets.jpg" alt="Your games on cabinets of their own"><br>Your games on cabinets of their own</td>
    <td width="50%"><img src="docs/arcade.jpg" alt="An arcade of original mini games"><br>An arcade of original mini games</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/aisle.jpg" alt="Every film you own, on a shelf"><br>Every film you own, on a shelf</td>
    <td width="50%"><img src="docs/box.jpg" alt="Pick up a box and turn it over"><br>Pick up a box and turn it over</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/hallway.jpg" alt="A hallway of screening rooms"><br>A hallway of screening rooms</td>
    <td width="50%"><img src="docs/drive-in.jpg" alt="Your film at the drive-in"><br>Your film at the drive-in</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/bedroom-1980s.jpg" alt="1980s bedroom"><br>1980s bedroom</td>
    <td width="50%"><img src="docs/bedroom-1990s.jpg" alt="1990s bedroom"><br>1990s bedroom</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/bedroom-2000s.jpg" alt="2000s bedroom"><br>2000s bedroom</td>
    <td width="50%"><img src="docs/den.jpg" alt="The den"><br>The den</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/record-shop.jpg" alt="Your music in the record shop"><br>Your music in the record shop</td>
    <td width="50%"><img src="docs/big-dome.jpg" alt="The big dome"><br>The big dome</td>
  </tr>
</table>

In a hurry? Skip the walk and browse everything the quick way:

![The home page, with a featured film and rows of posters](docs/browse.jpg)

These pictures show a small demo collection, not something Marquee comes with: films from 1930 and earlier, old jazz records and free games by hobby makers.

## Start

You need [Node.js](https://nodejs.org) 24 or newer and [FFmpeg](https://ffmpeg.org/download.html) (with `ffprobe`) on your PATH. [VLC](https://www.videolan.org) is optional. There is nothing else to install: Marquee uses no npm packages.

1. Download this repository.
2. On Windows, double-click `Start Marquee.cmd`. Anywhere else, run `node server.js`.
3. Open <http://127.0.0.1:4747> and choose your folders.
4. For film posters and details, paste in your own free TMDB key. Make an account at [themoviedb.org](https://www.themoviedb.org/settings/api) and copy the API key from its settings. Films play without one, but have no posters or descriptions.

The first start fetches details for everything you own. Later starts look for files without details and fetch only those. You can look around while it works. A few hundred films take a few minutes. Record sleeves are the slowest, because MusicBrainz allows about one question a second.

Marquee has been tested on Windows 11 only. macOS and Linux should mostly work, but PDF magazines open on Windows only. Reports are welcome.

## How to arrange your folders

| What | How |
| --- | --- |
| Films | Any folders. `Title (1999).mkv` works best. |
| Series | `Show S01E02.mkv`, in any folder. |
| Music | Any folders. Tags are read first, then file names. |
| Games | One folder with a sub-folder for each console: `NES`, `SNES`, `Genesis`, `PlayStation`, `N64`, `Game Boy`. |
| Comics | One folder with a sub-folder for each series. CBZ, CBR, PDF or folders of pictures. |
| Magazines | A sub-folder called `Magazines` inside the comics folder. |

Marquee only reads these folders. It never changes, moves or uploads your files.

If a film is matched wrongly, open it and choose the right one. For anything more, copy `config.example.json` to `data/config.json` and edit it while Marquee is closed. `exclude` hides anything whose path contains that text, and `clipFolders` lists folder names to treat as clips.

## What leaves your computer

Your files, folder names and watch history do not. To find details, Marquee sends titles, years, artist names and song names to these services:

| Service | Used for |
| --- | --- |
| TMDB | Film and series details, posters, cast photos, new and upcoming films, only if you add your own key |
| Wikidata, Wikimedia Commons | Film series, scores, cast photos |
| OMDb | IMDb scores and missing Rotten Tomatoes ones, only if you add your own key |
| Deezer, Mixcloud | Artist photos and covers |
| MusicBrainz, Cover Art Archive | Release years and sleeves |
| libretro-thumbnails, on GitHub | Game box pictures |
| EmulatorJS | The game emulator, fetched the first time you play and checked against known fingerprints |
| YouTube | Trailers, only when you press play on one |

Each of these can see your internet address, as any website can. Everything fetched is kept in the `data` folder, which git ignores. Delete that folder to start again.

TMDB allows copies to be kept for six months at most, so Marquee clears its pictures and details before then and fetches them again. Removing your key in the settings deletes them straight away. TMDB is free for personal use only; [its terms](https://www.themoviedb.org/api-terms-of-use) apply to your key.

This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.

## Security

Marquee listens on `127.0.0.1` only, so other devices cannot reach it, and it refuses requests made by other websites. It has no password, so do not put it behind a proxy or open its port to the internet. See [SECURITY.md](SECURITY.md).

## Donations

Marquee is free, and every feature works without paying. If it brought back a Friday night, you can [leave a tip on Ko-fi](https://ko-fi.com/opensourcestudios). Tips go towards the time and hardware for building more of it. A tip does not buy films, music, games, artwork or access to any.

## Legal

Marquee does not provide, link to or help you find copyrighted material. Use it with files you have the right to use. That includes game files and console BIOS files; none are supplied.

Marquee is not affiliated with or endorsed by any film studio, record label, game company or service named here. Product names belong to their owners and are used only to say what works with what.

Pictures and descriptions fetched for you belong to their owners and are for your own use at home. Please do not publish your `data` folder, or screenshots full of other people's artwork.

The code is under the [MIT License](LICENSE). Everything else included is listed in [CREDITS.md](CREDITS.md).

## Tests

`npm test` runs the quick checks. `node tests/run.mjs` runs the full set (memory, leaks, speed, picture), which needs Chrome or Edge and takes several minutes.
