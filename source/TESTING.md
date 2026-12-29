# Test report, 29 December 2026

"Real" means pictures taken from live Twitch streams that night. "Simulated" means generated or replayed data.

## Real data

| Test | Result |
| --- | --- |
| Agents in the in-game HUD, 34 strips labelled by eye, 960 px | 242 of 243 found, 0 wrong |
| Score in the same strips | 30 of 34 read, 0 wrong. Some of these strips were used to make the digit shapes |
| Loading screens, first look at new images (10) | 61 of 77 clear portraits, 1 confident error, 7 of 10 maps. Two problems found and fixed: stretched resolutions and one column hidden by a webcam |
| Loading screens, next 6 new images after the fixes | 47 of 47 clear portraits, 6 of 6 maps, 0 wrong. 1 of 3 partly covered portraits read, others left blank. One of 10 fully covered players got a guess, marked "please check" |
| Loading screen to the streamer's own gameplay. The app's recognition and matching code ran on live previews outside the app; I entered the agents visible on each loading screen and left the map out | 18 of 19 found |
| Teammates streaming the same match, run the same way | Found from each other's loading screens: 8 of 8 agents (73%) and 9 of 9 agents (97%) |
| Wrong streams shown as a match | 0 in about 450 comparisons |
| Minimap map check, 20 minimaps | 10 visible ones right, 10 covered ones left blank. Also used for tuning |

## Simulated data

| Test | Result |
| --- | --- |
| Phone photos: angle, blur, glare, moire. 90 light to moderate, not used for tuning | 767 of 780 agents found, 0 wrong, 88 of 90 maps, 0 wrong. 12 guesses for covered players, all marked "please check" |
| The same, 30 severe photos | 211 of 260 agents found, 7 wrong and 19 guesses for covered players, all marked "please check", 21 of 30 maps, 0 wrong |
| Mid-game screenshots (4) and photos (20) | 40 of 40; 182 of 200 with 5 wrong. The photos were used for tuning |
| Matching rules: reversed teams, dead agents, wrong map, conflicting agent, delayed stream, impossible score, doubtful photo reading | 23 of 23 pass |
| Whole app against a stand-in Twitch with 3,000 streams, Chrome and WebKit | The one correct streamer found, no others |

## Speed

Measured on a 2-core cloud machine, not an iPhone.

- Photo reading: 1.4 to 4 s typical, up to 12 s for poor photos or in WebKit
- 3,000 simulated streams: 35 to 55 s and about 45 MB
- 39 real streams in one batch: 0.7 s
- Memory for page data: about 7 MB in Chrome

## Not tested

- A physical iPhone. WebKit on Linux is the same engine family as Safari but not the same build
- Signing in to Twitch with a real Client ID, or listing every live stream with it. The endpoints were confirmed reachable from a browser and the flow was run against a stand-in
- A real phone photo of a monitor
- Battery use

## Known limits

- Evidence builds up over rounds. In the real tests a match first reached six agents between half a minute and 29 minutes after loading, partly because the test logger under-read some frames
- The percentage is an estimate, not a measured hit rate
- The minimap is often hidden by a webcam, so the map check is frequently unavailable
- Not found: streams outside the VALORANT category, delays longer than about seven minutes, gameplay shown in a small window
- iPhone pauses web apps when the screen locks or you switch apps
