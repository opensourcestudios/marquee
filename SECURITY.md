# Security

## How Marquee protects you

- It listens on `127.0.0.1` only, and answers only when the address asked for is this computer.
- It refuses requests from other websites, and every change needs a header that other sites cannot send.
- It serves only the files in `public` and the media in the folders you chose.
- The emulator is checked against known SHA-256 fingerprints before it is saved or run.
- Your settings, including TMDB and OMDb keys if you add them, are stored as plain text in `data/config.json`. Do not share that folder.

Anyone who can use your computer account can open Marquee. It has no password and is not built to face the internet.

Film, music, comic and game files are opened by FFmpeg, your system's archive tools and the emulator. Keep FFmpeg up to date, and be careful with files from people you do not trust.

## Reporting a problem

Please use **Report a vulnerability** on this repository's Security tab, not a public issue. Do not attach your `data` folder.
