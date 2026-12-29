# LobbyLens

Finds Twitch streamers who are in your VALORANT match from a photo of the loading screen. It runs entirely in the iPhone's browser engine as a Home Screen web app. There is no server.

## Install (iPhone only)

1. Save `index.html` and `icon.png` to Files.
2. In Safari open github.com/new, name the repository `lobbylens`, choose Public, turn on Add README, create it.
3. Open `github.com/YOUR-NAME/lobbylens/upload/main`, choose both files, Commit changes.
4. Settings > Pages > Branch: `main` > Save.
5. After a minute or two open `https://YOUR-NAME.github.io/lobbylens/` in Safari, then Share > Add to Home Screen.
6. Open it from the new icon and tap Connect Twitch. The app walks you through the free Client ID.

Any static HTTPS host works the same way.

## How it works

| Step | File | Method |
| --- | --- | --- |
| Read the photo | `photo.js`, `agents.js` | Finds portraits by masked normalised correlation with the official icons, then locks all ten slots to one perspective plane |
| Read the map from the photo | `mapphoto.js` | Compares the background artwork with each map's official splash |
| List streams | `twitch.js` | Official Twitch API, device code sign-in, every page of the VALORANT category |
| Read each stream | `scan.js`, `worker.js`, `jpeg.js`, `hud.js`, `digits.js` | Requests an unusual preview size so Twitch returns a current frame, downloads about the first 12 KB, decodes only the top strip, reads living agents and score |
| Check the map on stream | `minimap.js` | Matches the minimap silhouette, for candidates only |
| Decide | `match.js` | Adds up agents over time in both team orders; six or more agree and nothing certain conflicts |

New agents and maps are picked up from valorant-api.com once a day.

## Build and test

`npm install`, `npm run build`, `npm test`. To try the photo reader on a picture: `npm run photo -- picture.jpg`.

## Credits

Agent and map images: valorant-api.com. The idea of using Twitch previews came from github.com/buckket/vlr-matchups (AGPL-3.0); none of its code or models are used. Unofficial; not endorsed by Riot Games or Twitch.
