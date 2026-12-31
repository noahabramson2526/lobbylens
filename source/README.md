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
| Read each stream | `scan.js`, `worker.js`, `jpeg.js`, `hud.js`, `digits.js` | Requests an unusual preview size so Twitch returns a current frame, downloads about the first 12 KB, decodes only the top strip, reads the score and all ten places: agent visible, player dead, or covered by an overlay. Pictures older than 45 s are cached copies and are asked for again. Whoever looks like a result is looked at again at once with the whole picture, and the app shows exactly that picture |
| Find the map on stream | `scene.js`, `minimap.js` | Colour and edge statistics of the scenery, added up over several looks, plus the minimap outline when it is visible. For candidates only |
| Decide | `match.js` | See the rules below |

### Rules

- **No**: a clearly read agent is not on your board. One is enough, in any phase of the round, even if only two players are alive. Nothing else rules a stream out.
- **Yes**: at a moment when nobody is dead, every visible agent is on your board. Players covered by an overlay are left out of the count, so 7 of 7 visible is a yes. At least six agents must agree.
- **Shown only from 20%**: agents, map, score and match time give a percentage. Results and "Still checking" need at least 20%, or they stay hidden while the app keeps watching them. A card also needs a second look, with the whole picture, that agrees with the first.
- **Lower cutoff when nobody is likely**: once everybody was checked and nobody has 20%, the best of the rest are shown under "Unlikely, but not ruled out", after at least three looks: the best three from 5%, or all from 2% if at most three are left. All others that no agent contradicts stay behind a "Show" button, because nearly all of them are other matches with the same popular agents.
- **Yellow agents**: another agent in the place of a yellow (doubtful) one does not rule a stream out, but it divides the odds by about seven, because nine in ten yellow agents are right. The card says which one to check.
- **One whole team is a last resort**: all five of one side read in one look, while the other side stays completely covered (not dead) at three looks over a minute. It only shows after everybody was checked and if nothing better was found.
- **Still checking**: everything fits so far, but somebody was dead at every look. The next round start decides. Looks with dead players can add up to a yes only once all ten agents have been seen, or when the same places stay empty for four rounds or more, which means something covers them.
- Score, match time and map only change the percentage. For the score the app works out how often your match would show it at that moment (a round takes 90 s, give or take 29) and how common it is among all live matches. So with a screenshot, where score and time are known, a different score counts heavily against a stream and the same score counts as much as three or four agents.
- A search needs six agents. With eight or more, or with the match time set, there are far fewer lookalikes. If only one whole team is known, a second button allows a less certain search.

### Speed

Twitch takes about 1.3 s to draw a fresh preview, whatever its size, so a search is mostly waiting. The app therefore waits for many pictures at once (`Flow` in `scan.js`): it starts with 40 and goes up to 112 as long as the waiting time stays the same, and down when the connection or Twitch gets slower. A browser that only gets an HTTP/1.1 connection is limited to 6 by itself.

The work per picture is kept small by quick checks before exact ones: every place is first compared with all agents on a 6 x 6 grid, and only the likely ones in full. Pictures without a HUD used to cost the most, because the reader tried every possible layout; now one quick pass over the strip shows whether there is anything to look for.

### About you

Region (`fit.js`) decides who is checked first and shifts the percentage slightly. It never rules anyone in or out, and with nothing set the app behaves as before. Languages follow from the region:

| Region | First | Next | Last |
| --- | --- | --- | --- |
| Americas | English | Spanish, Portuguese | everything else |
| EMEA | English, French, German, Turkish, Spanish, Italian, Polish, Russian, Arabic | other European languages, Hebrew | everything else |
| Asia | Japanese, Korean, Chinese, Thai, Indonesian, Vietnamese, Filipino, Hindi, Malay | English, Tamil, Telugu, Bengali, Urdu | everything else |

Twitch has no region field, so region is judged from the language of the title, or of the stream when the title does not say, plus words such as "EU" or "1PM EST". The weights are judgement, not measured rates. Rank is optional and counts least: it is read from titles and tags, goals and former ranks ("Road to Radiant", "ex Radiant") are ignored, and the result only moves the order and the percentage a little. Choose Not set to switch it off.

### Your answers

Right and Wrong on a result are stored on the phone (`book.js`), never sent anywhere. Wrong hides the streamer for that match. Right, or Remember, puts the streamer on a list that is asked for directly and checked first in every scan. Settings compares the percentages the app gave with your answers.

New agents and maps are picked up from valorant-api.com once a day. The scenery check knows the seven maps of the rotation of December 2026 (Abyss, Bind, Corrode, Haven, Lotus, Summit, Sunset); other maps need a visible minimap. After a rotation change, retrain it with `npm run train -- frames` (see `tools/train_scene.py`).

## Build and test

`npm install`, `npm run build`, `npm test`. To try the reader on a loading-screen photo or a mid-game screenshot: `npm run photo -- picture.jpg`.

## Credits

Agent and map images: valorant-api.com. The idea of using Twitch previews came from github.com/buckket/vlr-matchups (AGPL-3.0); none of its code or models are used. Unofficial; not endorsed by Riot Games or Twitch.
