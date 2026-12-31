# Test report, versions 1.1 to 1.11, 30 December 2026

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

## Reported by the owner

Version 1.1 works on a physical iPhone. Version 1.0 on a physical iPhone with a real Twitch sign-in found three streamers in the owner's match, all correct.

## Not tested

- Versions 1.9 to 1.11 on a physical iPhone or with a real Twitch sign-in. WebKit on Linux is the same engine family as Safari but not the same build
- Battery use

## Known limits

- The scenery check knows Abyss, Bind, Corrode, Haven, Lotus, Summit and Sunset. Other maps need a visible minimap, and a rotation change or map rework needs retraining
- With few visible agents and popular picks, another match can look the same. The app then says "Possible" with a low percentage
- The percentage is an estimate, not a measured hit rate
- Not found: streams outside the VALORANT category, gameplay shown in a small window, streams with a hidden HUD
- iPhone pauses web apps when the screen locks or you switch apps

All speeds were measured on a 2-core cloud machine, not an iPhone.
