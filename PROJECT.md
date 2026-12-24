# Sill: the whole project

Status: 25 December 2026. Working prototype, runs on one computer, not deployed.
Code: https://github.com/rushanadv/sill

This is the overview: what Sill is, what works, how it is built and what is left. [README.md](README.md) holds the longer notes on sources, licences and limits.

## 1. What Sill is

Sill is a live-sky website. You open it and you are already at a window, with the real sky over your city outside and its name written in the mist on the glass. Wipe the glass, move to the garden, look up at every satellite above you, or look out from any other city on Earth. You can invite up to seven friends to sit under the same sky.

Behind one button, "Other modes" opens rankings of what is happening right now: aurora, rain, internet drops, electricity, air, flights and radio, all on one globe.

It was first called Aurora Window. It was renamed Sill, after the window sill you watch from.

Principles that shaped it:

- **Real first.** Weather, sun, moon, stars, aurora, satellites and aircraft come from data or astronomy. Old, missing or estimated data is labelled, not passed off as live.
- **The place is imagined.** The garden, room, cat and hills are drawn. The sky over them follows the real conditions.
- **Colour has meaning.** Warm is where you are, cool is the sky, and anything you can press is lamplight.
- **No accounts and no keys** to use it or run it.

## 2. Run it

```bash
npm install
npm run dev
```

Then open http://localhost:3210.

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 3210 |
| `npm run build`, then `npm run start` | Production build and server on port 3210 |
| `npm run typecheck` | Type check |
| `npx tsx --test tests/*.test.ts` | All 37 tests |

Optional settings go in `.env.local` (copy `.env.example`): `WINDY_API_KEY` for extra cameras (never tried with a real key), `NEXT_PUBLIC_SITE_URL` for link previews, `IODA_URL` for testing.

## 3. What you can do

### First page

The page is the window itself, drawn live. Nothing on it is a picture of something else.

- **The name on the glass.** The city is written in the mist as if by a finger, and it drips. Moving the pointer, or a finger on a phone, wipes the glass clear. The mist slowly comes back.
- **Your city**, guessed from the browser's time zone and labelled as a guess. "Use my location" finds the nearest city.
- **Look out from any city.** Type any city, or pick one of up to six where something is happening this minute. The glass mists over, the new name is written, and it clears onto that place. The room, the candle and the cat stay where they are.
- **Two ways to sit**: window sill or garden. "Sit down" moves closer and brings the full controls.
- **Look up**: the number of satellites above the city, what they do, a live circle of the whole sky, and the globe with every one of them drawn over it. If part of the catalogue is missing, the page says "at least".
- **Other modes** holds everything else: the seven modes with their current answer, Leave it on, Sit together, Share, and a real camera when one is nearby.

Without WebGL the page shows a still picture of the window. With reduced motion, the name appears at once and nothing swings or pushes in.

### Garden and window

- A 3D garden with a fire, string lights, trees suited to the region and a skyline made from the coordinates.
- A room with a window, candle, mug, books and a cat. Rain runs down the glass and frost grows on it.
- Aurora, stars, moon, meteors, cloud, rain, snow and daylight follow the forecast. A timeline moves through the coming hours.
- Space Station passes at eight times real speed, and lights of real aircraft near listed airports.
- **Real window**: swaps the drawn view for a recent photo from a nearby public camera, where terms allow it.
- Synthesised sound that matches the weather, and lamps you can switch off.
- Keys: `V` garden or window, `L` lights, `M` sound, `Esc` back.

### Other modes

| Mode | What it answers | Main sources |
|---|---|---|
| Sky | Best aurora, stargazing, meteors | NOAA, Open-Meteo, CelesTrak |
| Weather | Moving rain, snow, clear skies | RainViewer, Open-Meteo |
| Internet | Countries furthest below their usual level | IODA, RIPE Atlas, RIPEstat |
| Electricity | Lowest carbon, changing fastest | Energy-Charts, NESO, CAISO, NYISO |
| Flights | Aircraft observed near 30 airports, recent runway approaches | adsb.lol, OurAirports |
| Radio | Stations you can play in a city, recent headlines | Radio Browser, GDELT |
| Air | Biggest changes, your city, India | Sensor.Community, AirNow, UBA, CPCB, NEA, Copernicus |

Every mode screen has the same shape: one answer on the left, the planet on the right, and one button. Sky and Weather offer a seat (window sill or garden). The others open their evidence, runways or stations. "More places" opens the search and the rest of the ranking, and "Other modes" switches screens. Weather, Electricity, Internet and Air can replay recent hours when there is data.

- **Leave it on** (under Other modes): a fullscreen journey that changes place about every five minutes. It can follow the aurora, the sunset or the best sky right now.
- **Satellites above** (under Other modes): satellites above any place, with estimated coverage for Landsat and Sentinel-2.

### Sharing

- **Share this sky** copies a link with the mode, place, view and time. It needs no backend.
- **Sit together** opens a room for up to eight. The host's place, hour, replay, Space Station pass and radio station are shared. Everyone keeps their own view and sound, and has a lantern that flares when tapped. If the host leaves, whoever has been there longest takes over.

## 4. How it is built

| Part | Choice |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript 7 |
| 3D | three.js with custom shaders, GSAP for movement |
| Orbits | satellite.js in a web worker |
| Audio | Web Audio for ambience, hls.js for radio |
| Images on the server | sharp, which also decodes radar pictures |
| Styling | One plain CSS file |
| Database | None. The server caches data in memory and temporary files |

How data reaches the page:

1. The server asks each public source, checks the answer and caches it (`src/lib/live`).
2. The browser reads those answers from `/api/...` and ranks them (`useFeeds.ts`, `modes.ts`).
3. Choosing a place loads its forecast, nearby cameras and airport reading (`useSelectedPlace.ts`).
4. One 3D engine draws the globe, garden and room (`src/gl/engine.ts`).

### Where things live

| Path | Contents |
|---|---|
| `src/app` | Page, styles and API routes |
| `src/components/App.tsx` | Ties the state together |
| `src/components/Landing.tsx`, `OtherModes.tsx`, `Dome.tsx` | First page, the Other modes screen and the satellite circle |
| `src/components/Home.tsx` | Mode screens |
| `src/components/Seat.tsx`, `RealWindow.tsx` | Controls while watching, real camera view |
| `src/components/Flights.tsx`, `Radio.tsx`, `SatellitePanel.tsx`, `Ambient.tsx`, `Together.tsx` | One feature each |
| `src/gl` | Globe, garden, interior, writing and mist on the glass (`breath.ts`), sky, weather, satellites, lanterns |
| `src/audio` | Synthesised ambience |
| `src/lib` | Astronomy, ranking, links, wording, satellites |
| `src/lib/live` | One file per kind of outside source |
| `src/lib/together` | Room rules, messages, storage and client |
| `src/data` | Bundled cities, towns, regions, airports, time zones |
| `scripts` | Rebuild bundled data, compare flight approaches |
| `tests` | Unit tests |

### API routes

| Route | Returns |
|---|---|
| `/api/sky`, `/api/space` | Ranked places and aurora; solar wind, storms and the Space Station orbit |
| `/api/weather`, `/api/radar/[frame]`, `/api/clouds` | Rain and snow ranking, radar frames, cloud picture |
| `/api/place`, `/api/measured` | Forecast for a point, nearest airport reading |
| `/api/cams` | Camera positions, or cameras near a point |
| `/api/internet`, `/api/internet/[code]` | All countries, or one |
| `/api/electricity` | Power mix by grid |
| `/api/air`, `/api/air/near` | City ranking, or stations near a point |
| `/api/flights`, `/api/radio` | Airports and approaches; stations and headlines |
| `/api/orbits` | Satellite catalogue |
| `/api/room` | Rooms for sitting together |

## 5. Privacy

- No accounts, names or chat. The app contains no analytics.
- "Use my location" turns the position into a city inside the browser. The exact position is not sent or stored. The city is kept in the browser's local storage.
- The city's coordinates go to Sill's server to fetch its weather. They appear in the address once you sit down, and in links you share.
- City searches on the globe go straight from the browser to Open-Meteo. The search inside the satellite panel stays in the browser.
- Camera pictures and radio come directly from their owners, who can see the visitor's IP address.
- Room ids are random, stay in the part of the address that is not sent to servers, and rooms close after ten minutes empty. Anyone with the link can join.
- The flight feature shows no registrations, owners or individual histories.

## 6. What has been checked

All on one Mac in Chrome, on 23 and 25 December 2026. Some measurements predate the latest change.

| Check | Result |
|---|---|
| Unit tests | 37 of 37 pass |
| Type check and production build | Pass |
| Frame rate, first page | 60 fps at 1440x900 and 390x844 |
| Frame rate, garden and window with eight people | 60 fps |
| Accessibility (axe) | No violations on the first page and the Sky mode |
| Reduced motion, no WebGL, location denied | Work |
| Two browsers in a room | Within 0.1 s for place, hour and sitting down; 0.6 s at worst for changing mode |
| Host closes the tab | Control passes after about 12 s |
| Flight approaches | 46 of 47 seen through OpenSky were also seen through adsb.lol |
| Radio | 16 of 20 sampled cities played within two tries |

Not checked: real phones, other browsers, rooms between different networks, Internet replay with live data, and Windy with a real key.

## 7. Known limits

- **One server only.** Rooms and caches live in memory. A restart ends every room, and several servers would multiply calls to outside sources.
- **Open-Meteo's free tier is non-commercial**, with 10,000 calls a day. One busy server uses roughly 7,400 plus one per place opened.
- **Flights allow about 330 requests a day**, so only a few airports are fresh at once and a busy day can run out.
- **Satellite positions are estimates.** The orbits are a download of about 1 MB, made after the globe loads.
- **The time zone guess is often the wrong city.** In India it is always Kolkata. Some zones have no match and open on the best aurora instead.
- **The window needs a moment.** It appears after about 2.5 seconds here, and about 7.5 on a simulated slow phone. A misted picture and the city name show until then.
- **Radio and cameras come and go.** Being listed does not mean a station or camera works today.

## 8. Before a public launch

1. Get a commercial Open-Meteo plan, or keep the site non-commercial.
2. Check the terms of each camera owner, RainViewer, PhenoCam and AuroraMAX.
3. Pick a host that allows responses to stay open, or rooms will not work.
4. Set `NEXT_PUBLIC_SITE_URL`.
5. For more than one server, add shared storage for rooms and caches. Upstash Redis fits the current code best. Cloudflare Durable Objects would need a second service. Neither has been added.
6. Choose a licence. The repository has none, so others have no clear right to reuse the code.
7. Test on real phones.

## 9. Open decisions

- **Rooms:** kept in memory for now, by choice.
- **Plane-spotting places:** five are drafted in [WATCH-PLACES.md](WATCH-PLACES.md). They stay hidden in the app until reviewed.

## 10. How it got here

| Step | What was added |
|---|---|
| Start | Globe, garden, window, first five modes, cameras |
| Phase 1 | Cleaner structure and shareable links |
| Phase 2 | Real camera pictures behind the window glass |
| Phase 3 | Leave it on |
| Phase 4 | Satellites and radio |
| Phase 5 | Flights |
| Phase 6 | Share this sky and Sit together |
| Rename | Aurora Window became Sill |
| First page | Your city's sky first, with every feature arranged around it |
| The window | The first page became the live window, with everything else behind Other modes |
| The modes | All seven mode screens now share the first page's calm layout |
