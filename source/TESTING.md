# Test report, versions 1.1 to 1.12, 30 December 2026

"Real" means pictures taken from live Twitch streams that day. "Simulated" means generated or replayed data. "Tuned on" marks tests whose pictures also helped to set thresholds, so they show that nothing broke rather than how well new cases go.

## Real data, new in 1.1

| Test | Result |
| --- | --- |
| Live search with the app's own engine over about 265 live streams, 12 random line-ups | 11 found, first yes after 5 to 59 s. The twelfth stream's match had ended (9-13) and it went offline. No wrong streamer shown |
| The same with 3 line-ups where two streamers were in one match | Both found, 3 of 3 times |
| Three screenshots of one match sent by the app's owner, each used as the board against the other two | 6 of 6 a yes. In the picture with three players partly covered by an overlay, all three were read from the visible half |
| The same match searched in 360 saved HUD strips of 158 streamers | Two streamers found, both with 10 of 10 agents. 153 a clear no, 3 still open with only one agent seen |
| Every complete line-up (134) against every other strip | Own stream: 78 of 78 a yes with nobody dead, 132 of 132 kept open with somebody dead, never a no. Other streams: 46,362 a no (25,282 of those with players dead), 1,520 open, 14 a yes. 12 of the 14 were streamers who really shared a match. The other 2 are one pair that fits 7 of 7 visible agents by chance; the app shows it as "Possible", about 10% |
| Dead or covered, 87 difficult strips labelled by eye (tuned on) | "Nobody dead" judged right in 85. The 2 misses were on the careful side |
| Map from the scenery, 37 live matches of streamers never used for training | 35 declared, 0 wrong, 2 undecided. Usually 5 looks |
| Map from the scenery, 120 more live matches, streamers partly used for training | 107 declared, 0 wrong |
| Map from the scenery on maps outside the rotation, 29 live matches | 4 wrongly declared as a rotation map. So the scenery is ignored when your own map is not in the rotation |

The true map in these tests came from the app's minimap reader. Single frames are right about 7 times in 10, which is why several looks are added up.

## Real data, repeated from 1.0

| Test | Result |
| --- | --- |
| Agents in the in-game HUD, 34 strips labelled by eye, 960 px (tuned on) | 243 of 243, 0 wrong |
| Score in the same strips (tuned on) | 30 of 34 read, 0 wrong |
| Loading screens, 16 pictures (tuned on) | 123 of 124 clear portraits, 16 of 16 maps, 0 wrong. On first look, before fixes, 10 of these gave 61 of 77 and 7 maps |
| Loading screen to the streamer's own gameplay, run with 1.0 | 18 of 19 found |

## Simulated data

| Test | Result |
| --- | --- |
| Rules: covered players, dead players, two players left, reversed teams, wrong map, impossible score, doubtful photo reading, match change | 39 of 39 pass |
| Whole app against a stand-in Twitch playing real frame sequences, 900 streams, Chrome and WebKit | Only the right streamers found. Same result in Chrome with 20% of the pictures replaced by old ones from other matches |
| 3,000 streams in Chrome, with a stand-in that answers at once | 57 s, 45 MB, only the right streamer found. See 1.7 for realistic waiting times |
| Phone photos of loading screens: angle, blur, glare, moire. 90 light to moderate | 767 of 780 agents, 0 wrong. 12 guesses for covered players, all marked "please check" |
| The same, 30 severe photos | 211 of 260 agents. 7 wrong and 19 guesses for covered players, all marked "please check" |
| Mid-game screenshots (4) and photos (20, tuned on) | 40 of 40; 182 of 200 with 5 wrong |

## Added in 1.2 to 1.5

| Test | Result |
| --- | --- |
| Region and rank guesses, about 30 real stream titles and further made-up ones | 263 of 263 checks pass. The rules were written with these titles in view |
| Verdict with the strongest weight for or against a streamer | Never changes. The percentage moves from 96% to between 76% and 99% with seven visible agents, and stays at 100% with ten |
| Stand-in Twitch, 900 streams, each of the three regions | Americas: English streams at place 52 on average, Spanish and Portuguese 248, others 558 or later. EMEA and Asia put their own languages first in the same way. The right streamer was found every time |
| Right, Wrong, Undo, Remember, tapped while the scan refreshes, Chrome and WebKit | Works; 21 of 21 quick taps counted |

The weights are judgement. How much sooner this finds real streamers has not been measured.

## Added in 1.7: speed

Old is 1.6, new is 1.7, on the same machine. The stand-in Twitch waits as long as the real one did that day (10% of fresh pictures within 0.46 s, half within 1.3 s, 90% within 1.85 s).

| Test | Old | New |
| --- | --- | --- |
| 900 streams, Chrome: everyone checked | 86 to 89 s | 15 s |
| The same: right streamer on screen | 17 to 18 s | 4 to 5 s |
| 3,000 streams, Chrome: everyone checked | 290 s | 41 s |
| The same: right streamer on screen | 151 s | 22 s |
| 900 streams, WebKit: everyone checked | 60 s | 17 to 24 s |
| 900 streams over a slow connection (2 Mbit/s) | 92 s | 59 to 61 s |
| Data for 3,000 streams | 46 MB | 48 MB |
| Work per picture, 28 live channels on the real Twitch | 39.5 ms | 13.2 ms |
| Reading a loading-screen photo, 19 pictures | 5.2 s | 2.4 s |

Same accuracy:

| Test | Result |
| --- | --- |
| Old and new reader on 4,076 pictures of real HUD strips at several sizes | 5 differ. In 3 the new one is right and the old one was wrong, in 1 both are wrong, and 1 is a half-covered agent that only the old one named |
| The 360 hand-checked strips at full quality, and 28 live channels | Read identically |
| Loading screens, mid-game screenshots and photos, simulated phone photos, the owner's three screenshots | Same counts as in the tables above |

Under difficult conditions, 900 streams unless stated:

| Test | Result |
| --- | --- |
| Real Twitch image server, 1,200 fresh pictures, up to 112 at once | 16 s, every request answered, waiting time unchanged |
| 20% old pictures from other matches | Only the right streamers found. This test showed that an old picture was trusted when it was the very first to arrive; fixed in 1.7 |
| 10% of requests refused | 28 to 31 s, nobody lost. Version 1.6 took a refused request for a stream that had ended |
| Server that allows 40 pictures a second | 40 s, nobody lost |
| HTTP/1.1 only, 300 streams | 68 s. The browser's own limit of 6 connections applies |
| Partial downloads blocked, 300 streams | 66 s and 21 MB, right streamers found |

`npm test` also runs the scan in virtual time: order, repeats, old pictures, wrong phone clock, refused requests.

## Added in 1.8: one whole team is enough

| Test | Result |
| --- | --- |
| Rules, with 20 new checks for this one | 63 of 63 pass |
| Every complete real line-up against every other strip, as in 1.1 | 31 looks that used to stay open are now a yes: 25 of the stream itself, 6 of streams that really shared the match. No new wrong ones: still the 2 from 1.1. All 46,362 a no stayed a no |
| How often two different matches have the same five agents on a team, 216 real teams | 1 in 428 pairs |
| Percentage shown for one whole team alone | 9% in the middle, 40% once the map fits as well |
| Stand-in Twitch, a streamer whose webcam covers their own team | Shown at once at about 52% (an unusual team), 87% to 89% after the map fitted, 99% after two covered players came into view |

In 360 real strips, 30 had one whole team while somebody on the other side was dead, and none had a side completely covered. The webcam case was therefore tested with composed pictures only.

## Added in 1.9: fewer wrong results

The owner reported too many wrong results in 1.8. Cause: with only five or six agents on the board, a popular team fits dozens of streams, and every one of them was shown, however low its percentage.

Method: the app's real scanner in virtual time against 2,800 streams, about the usual number of live VALORANT channels. Line-ups, deaths and covered players were drawn from the 360 real strips, one stream was in the player's match. Three situations: loading screen, loading screen without a time, mid-game screenshot. The rules were tuned on one set of random searches; "new" below is from another set of 40 searches per situation and board size.

After 5 minutes, wrong streamers on screen (average, worst search) and how often the right one was on screen:

| Agents on the board | 1.8 | 1.9 |
| --- | --- | --- |
| 8 or 10 | 0.40 (43), 99% | 0.01 (2), 100% |
| 6 | 4.76 (84), 95% | 0.43 (8), 99% |
| One whole team only | 4.34 (62), 95% | 0.42 (5), 97% |

- After 2 minutes the right one was on screen in 91% (1.8: 97%) with 8 or 10 agents and 77% (84%) with six; the two versions ran on different random searches
- Cutoffs from 5% to 60% were compared. 20% removed nearly all wrong ones and hardly any right ones; 60% lost up to 40% of the right ones with few agents
- Counting the "Show" button, 1 of 480 right streamers was missing after 5 minutes: only 2 agents could be seen, and only one team was known
- A webcam covering the streamer's whole team, ten agents known: right one shown in 95% after 3 minutes and in all 40 searches after 5
- This is a simulation. It assumes that agents and maps are read correctly

`npm test`: 66 rule tests and 27 scan tests, plus the fit tests, pass.

## Added in 1.11: every search starts from zero

"Find streamers" used to continue a search younger than 10 minutes, with everything seen before. Replayed in Chrome with 600 stand-in streams:

| Situation | 1.10 | 1.11 |
| --- | --- | --- |
| Edit, then Find streamers | Stayed at 600 of 600 with the old results | 0, then everyone checked again |
| The stream list fails while loading | Needed a manual new scan | Continues by itself |
| Background workers ended in the middle of a search | Not tested | Continues by itself within a minute |
| Match time unknown, a stream still shows the match before | Ruled out for good | Looked at again after about two and a half minutes |
| Marked wrong, then Scan again | Came back as a result | Stays away for this match |

## Added in 1.12: the right pictures, far fewer wrong results

The owner reported wrong previews and many false positives in 1.11. What was found:

- **Previews.** Cards asked Twitch for a separate small picture in one of only 60 sizes. Twitch keeps each size for up to five minutes, so a repeated size brought back an old copy. In a 10-minute recording of 63 live channels 38% of those pictures were older than 20 s, the oldest almost 6 minutes. Of the 3,867 pictures the app judged by, none was old
- **"Not sure, but not ruled out"**, added in 1.9, showed up to five streams without a minimum percentage, in nearly every search in which nobody was streaming the match
- **Yellow agents** excused any other agent in their place at little cost, although nine in ten of them are right (307 of 337 in simulated phone photos)
- **Score and time** hardly counted, and the time inside iPhone screenshots (PNG) was not read
- **The earlier simulations** always had a streamer in the match and only confirmed agents, so they did not show any of this

### Recorded real streams

Two recordings of 63 live channels, 10 minutes each. The rules were tuned on the first; the table is from the second (46 channels in a match), 1,500 searches per line. Wrong results are counted when nobody streams the match and scaled to 2,800 streams. "Different" counts everybody who was on screen at any time in 5 minutes.

| Board | Wrong on screen after 1 / 2 min, 1.11 | 1.12 | Different wrong ones, 1.11 | 1.12 | Right one shown after 2 min, 1.11 | 1.12 |
| --- | --- | --- | --- | --- | --- | --- |
| Screenshot, time known | 0.5 / 0.2 | 0.2 / 0 | 0.7 | 0.2 | 90% | 94% |
| Screenshot, time unknown | 3.0 / 0.6 | 0.6 / 0.4 | 3.2 | 0.8 | 95% | 93% |
| Loading screen, 3 yellow, time known | 0.2 / 0 | 0 / 0 | 1.7 | 0 | 100% | 99% |
| Loading screen, 3 yellow, time unknown | 1.3 / 0.1 | 0 / 0 | 2.5 | 0 | 100% | 100% |
| 8 agents, time unknown | 3.9 / 1.3 | 1.0 / 0.8 | 6.0 | 1.9 | 94% | 94% |
| 8 agents, 2 yellow, time unknown | 14.0 / 7.5 | 1.8 / 1.5 | 18.1 | 3.4 | 96% | 89% |
| 6 agents, time unknown | 10.3 / 6.9 | 3.0 / 2.9 | 13.3 | 5.1 | 94% | 81% |

One in eleven yellow agents was wrong in these searches. The right ones missing from 1.12 are behind the "Show" button unless the stream had left the match. A search of 63 streams stands for one of 2,800 here, so a few more would be behind the button in a real search with six agents.

### Simulation with 2,800 streams

240 searches per version and case, six kinds of boards:

| | 1.11 | 1.12 |
| --- | --- | --- |
| Nobody streams the match: wrong ones on screen after 2 min | 0.62 | 0.08 |
| Different wrong ones in 5 min, average (worst search) | 1.57 (19) | 0.31 (12) |
| Searches without a single wrong one | 52% | 82% |
| Somebody does: right one shown after 2 / 5 min | 96% / 100% | 96% / 97%, the rest behind "Show" |

### Real Twitch pictures, live

The app's real scanner in Chrome against about 60 live channels. What one stream showed at that moment (7 to 10 agents, score, time) was the board, as if it were the player's screenshot.

| | Result |
| --- | --- |
| 24 boards from fresh screens | The stream itself found 24 of 24 times, on screen after 0.7 to 4.1 s |
| Others shown | 9, all from the same match: same ten agents, same or mirrored score. No wrong one |
| Pictures of the results | 1 to 9 s old. In one search 21 old copies came back and were asked for again |
| 8 more boards whose screen was up to 5 minutes old | Own stream found in 3. What the other 5 streams showed by then was not recorded, so this run was repeated with fresh screens (above) |

These lists are short. With all live channels there are more lookalikes, see the two tables above.

### Pictures on the cards

- Chrome with a stand-in Twitch, also with 30% old copies among its pictures: every picture on a card was byte for byte the one that had been read, none was old, and none stayed after a new search began
- The same check in the scan tests: a card disappears when another match comes on screen, and somebody who fits again later comes back with a new picture
- A wrong yellow agent on the board: the right streamer was still found, and the card named the agent to check
- Time and score of three real iPhone screenshots read, search started with them, right streams at the top
- WebKit: right streamer found, with its picture

The model for rounds (90 s, give or take 29) was checked against 172 rounds on live streams: after 4 minutes it expects three finished rounds in 50% of cases, the streams showed 51%. Scores were misread in 3 of 2,027 looks.

`npm test`: 99 rule tests, 263 fit tests and 65 scan tests pass. Speed is unchanged: 3,000 streams in 42 s with the stand-in.

## Reported by the owner

Version 1.1 works on a physical iPhone. Version 1.0 on a physical iPhone with a real Twitch sign-in found three streamers in the owner's match, all correct.

## Not tested

- Versions 1.9 to 1.12 on a physical iPhone or with a real Twitch sign-in. WebKit on Linux is the same engine family as Safari but not the same build
- Battery use

## Known limits

- The scenery check knows Abyss, Bind, Corrode, Haven, Lotus, Summit and Sunset. Other maps need a visible minimap, and a rotation change or map rework needs retraining
- With few visible agents and popular picks, another match can look the same. The app then says "Possible" with a low percentage
- The percentage is an estimate, not a measured hit rate
- Not found: streams outside the VALORANT category, gameplay shown in a small window, streams with a hidden HUD
- iPhone pauses web apps when the screen locks or you switch apps

All speeds were measured on a 2-core cloud machine, not an iPhone.
