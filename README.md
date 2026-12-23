# Aurora Window

What the planet is doing right now, on one globe. Pick a mode, get a ranked answer, open the evidence, replay the
day. In Sky and Weather you can also go there: sit in the garden or stay by the window.

    npm install
    npm run dev        # http://localhost:3210

No keys are needed.

## Modes and where the numbers come from

| Mode | Answer | Sources |
|---|---|---|
| Sky | Best aurora, stargazing and meteors | NOAA OVATION, Kp forecast, solar wind, hemispheric power and storm notices, Open-Meteo, IMO shower list, CelesTrak (Space Station), airport readings, sky cameras |
| Weather | Moving rain, snow, clear skies | RainViewer radar, Open-Meteo, airport readings (aviationweather.gov), cameras |
| Internet | Biggest drops against usual | IODA (routes, probing, Google traffic, background traffic), RIPE Atlas, RIPEstat routing |
| Electricity | Lowest carbon, changing fastest | Energy-Charts, NESO (Great Britain), CAISO, NYISO |
| Air | Biggest changes, near a city, India | Sensor.Community, AirNow, UBA (Germany), CPCB (India), NEA (Singapore), Copernicus via Open-Meteo |

## Cameras

About 11,600 open cameras, none of which need a key: roads in Finland, Iceland, Lithuania, London, Hong Kong, Singapore,
New Zealand, New South Wales, British Columbia, Calgary, Washington, Oregon, California and Iowa, landscapes from
PhenoCam, rivers from the US Geological Survey, buoys from NOAA, and whole-sky cameras in Kiruna, Skibotn, Metsähovi and
Yellowknife. A camera is only shown if its picture is less than three hours old. They are listed in
`src/lib/live/cams.ts`, one short function per owner.

Looked at and left out: Sodankylä's sky camera forbids public display. Austin's pictures were days old. The other Canadian
511 services, Alaska and Queensland want their own key.

Clouds on the globe come from EUMETSAT via clouds.matteason.co.uk. Stars, moon, sun and radiants are computed for the
place and minute in `src/lib/astro.ts`.

## How ranking works

- **Internet**: how far each source is below the same time on other days, weighted by how many sources agree. A
  country is only coloured when they do.
- **Electricity**: grams of CO2 per kWh of generation in that grid, using IPCC lifecycle medians. Imports are not
  counted. Only grids with a recent, complete reading are ranked.
- **Air**: the last hour against the average of the last 24, by micrograms and by proportion. Most of a city's
  stations have to move the same way.
- **Weather**: radar intensity and movement. Places with a live camera come first.
- **Routes, second opinion** asks RIPEstat about one country at a time, so it only checks the eight most troubled
  countries and any country a visitor opens.
- **Space Station** passes are worked out in the browser from its published orbit (`src/lib/station.ts`), and shown only
  when the ground is dark and the Station is in sunlight. The scene shows a pass at eight times its real speed.
- **Aurora later tonight** is OVATION scaled by the Kp forecast. It is an estimate.

The landscape, garden and room are imagined. Each place gets its own skyline from its coordinates.

## Optional settings

Copy `.env.example` to `.env.local`.

- `WINDY_API_KEY` adds Windy's cameras. The adapter has not been tried with a real key.
- `NEXT_PUBLIC_SITE_URL` is used for link previews.
- `IODA_URL` points Internet mode at another IODA address, for testing.

## Before a public launch

- Open-Meteo's free tier is non-commercial and allows 10,000 calls a day. One busy server uses roughly 6,200 for the
  171 fixed places, at most about 1,200 for rainy ones, and one for each place somebody opens.
- Each server keeps its own copy of the data. Several servers multiply those numbers.
- Check the terms of RainViewer, PhenoCam, AuroraMAX and of every other camera owner. Cameras are shown from their owners' addresses.
- Outlines for California and New York are the states, standing in for the grid areas.

## Where things live

`src/lib/live` one file per kind of source, `src/lib` ranking, words and astronomy, `src/gl` rendering, `src/audio`
synthesised sound, `src/components` interface. `node scripts/regions.mjs` rebuilds the borders, cities and towns.

Keys while watching: `V` garden or window, `L` lights, `M` sound, `Esc` back.

## Interface and links

The client starts in App.tsx. Home and Seat render the two screens. useFeeds, useSelectedPlace, useScene and
useStationPass own the corresponding interactions. Each entry in src/components/modes.ts connects a feed URL,
ranking, timeline, globe drawing, facts and evidence. Labels and topics live in src/lib/lenses.ts.

src/lib/skyLink.ts reads and writes fragments. Old links such as #air still work. A selection can include a topic,
place, garden or window and a UTC timestamp in milliseconds. The closest available forecast hour is used when
restoring a forecast. Links contain the selected map coordinates and label. They do not archive old observations.
Run the link and ranking checks with `npx tsx --test tests/structure.test.ts`.

## Real window

At the current hour, choose Window, then Real when a recent eligible picture is available. Select the camera
name for the unobstructed image or the owner for its site. Room lighting and glass weather are simulated
from the selected place. The photograph can be some distance away. Its age uses the owner's timestamp or
Last-Modified, which may describe publication rather than exposure. Pictures expire after three hours.
The browser requests the original image directly. No image proxy, recording or WebGL texture is involved.
A full frame is fitted without cropping, so portrait windows can have space above and below the picture.

The window uses a narrower list than the existing evidence panel. This project adds no paid source or key.
The following policies apply to the window layer.

* [Caltrans CWWP2](https://dot.ca.gov/programs/traffic-operations/traveler-information/cwwp) provides
  travel information including CCTV for public, agency, media and commercial use under the
  [state conditions](https://dot.ca.gov/conditions-of-use). Credit Caltrans. No separate open licence assumed.
* [WSDOT](https://wsdot.wa.gov/about/policies/use-travel-information) retains ownership and allows
  informational display subject to revocation. Use “Camera image provided by WSDOT”, preserve the original,
  avoid misleading alterations and imply no endorsement. No separate commercial ban stated.
* [USGS](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) authored imagery
  is US public domain, including commercial reuse. Credit US Geological Survey. Third-party rights are excluded.
* [NOAA NDBC buoy cameras](https://www.ndbc.noaa.gov/buoycams.shtml) are generally daylight only.
  [NWS terms](https://www.weather.gov/disclaimer) allow public domain reuse including commercial use unless
  otherwise marked. Credit NOAA National Data Buoy Center, preserve marks and avoid implying endorsement.

No numerical quotas were identified on those policy pages. The window checks road metadata every five minutes
and buoy or river metadata hourly while visible. It only requests another image when its timestamp changes or
the visitor changes cameras. Metadata checks share the server cache. Sky and PhenoCam photography remain
outside this layer pending confirmation of redistribution terms. The site as a whole still has non-commercial
sources. A successful image response can contain an outage notice. The Caltrans detector recognises one
common design and cannot catch every provider's placeholder.

## Leave it on

In Sky, choose a journey and press Leave it on. Each link opens ready to start on a gesture.

* [Follow the aurora](./#sky?journey=aurora) uses the ranked NOAA forecast in darkness.
* [Follow the sunset](./#sky?journey=sunset) looks for a descending sun within ten degrees of the horizon.
* [Best of right now](./#sky?journey=best) interleaves the existing Sky feed winners without repeats within a round.

Visits alternate garden and window about every five minutes. The photo layer can use a recent eligible camera
on window stops. The journey only uses ranked place conditions, with no per-stop Open-Meteo requests.
The existing ten minute feed refresh checks Sky during a journey. Missing or expired conditions are skipped.
The place caption shifts over time. Move the pointer, touch the screen or press a key for controls. Escape exits.
Fullscreen and screen wake lock depend on browser support. Sound starts off. Visibility changes pause the timer
and release the lock. On return, the current stop gets another five minutes.

## Satellites

Open What could see this place from a ranked answer. Location permission is requested only from the button.
The satellite search uses bundled city data. Neither that search nor device coordinates enter the URL or
server requests. The worker fetches the same catalog from /api/orbits regardless of the observer.

* [CelesTrak GP rules](https://celestrak.org/NORAD/documentation/gp-data-formats.php) limit downloads to
  one per update. Server cache and failure backoff are six hours per group, with successful downloads kept on
  disk. Do not run independent downloaders behind one IP. Share the cache before scaling. Active includes
  Starlink, avoiding another bulk download. The other groups are resource, weather, stations and gnss.
  [Space-Track basic SSA policy](https://www.space-track.org/documentation) permits redistribution with
  appropriate citation. Credit U.S. Space Command, Space-Track.org via CelesTrak. No separate commercial
  licence assumed for CelesTrak products. Only basic GP elements and derived estimates are used here.
* [satellite.js](https://github.com/shashwatak/satellite-js) is MIT licensed. The JS entry points in
  src/lib/sgp4.ts avoid pulling nested WASM workers into Turbopack. Check these paths on dependency upgrades.
  The worker excludes elements over seven days from the requested time and updates about every four seconds.
  Roles use catalog groups and conservative name matching. Other includes unclassified missions.
* The [USGS Landsat 8](https://www.usgs.gov/landsat-missions/landsat-8),
  [Landsat 9](https://www.usgs.gov/landsat-missions/landsat-9) and
  [ESA Sentinel-2](https://www.esa.int/missions/about-us/directorates/earth-observation-programmes/copernicus/sentinel-2)
  links provide factual instrument specifications. No agency artwork, imagery or text is licensed or copied
  from these pages. No automated requests to them. USGS original facts are public domain, ESA retains its
  publication rights. Coverage uses the nominal cross-track swath and a two-second ground track segment,
  assuming nadir pointing. Neither tasking nor camera orientation is public here. Next rises use one-minute
  steps for up to 24 hours. Garden points require a sunlit orbit and solar altitude below minus six degrees.
  They indicate geometry only. Brightness, operating status and atmospheric visibility are unknown.

tests/sgp4-reference.json pairs CelesTrak GP elements (U.S. Space Command via Space-Track) with independent
Python sgp4 2.27 WGS72 TEME vectors for 2026-12-23 06:30 UTC. The five cases include low, sun-synchronous,
navigation, geostationary and highly elliptical orbits. Run all checks with `npx tsx --test tests/*.test.ts`.

## Radio

[Radio Browser](https://api.radio-browser.info/) publishes public domain metadata for commercial and
non-commercial software. It grants no rights to the broadcasts themselves. The server discovers mirrors
through DNS SRV, randomises them, identifies itself as AuroraWindow/1.0 and keeps the trimmed directory
for a day. It reports successful plays using the [click endpoint](https://api.radio-browser.info/howto).
The app neither records nor relays audio. Playback connects the listener to the broadcaster, which can see
their IP. Native HLS or hls.js (Apache 2.0) handles playlists. Regional blocks and browser policies can prevent playback.

The import requires HTTPS streams and sites, a successful last check within three days at import, and a
matching country in the bundled border raster. The nearest city within 35 km is an estimate. Many volunteers
use regional centres. Exact points shared by more than 15 unrelated website hosts are excluded on import.
City scores combine log station count, genre tags, languages and a local-language bonus where mapped.
No popularity or click counts enter the score. The browser receives summaries and one city's station list on demand.

[The GDELT Project](https://www.gdeltproject.org/) permits free commercial and academic use with a link
and citation under its [terms](https://gdeltproject.org/about.html). Publisher rights remain with the publishers.
The server asks for seven days of headlines, caches for an hour and spaces requests by at least 5.1 seconds
across visitors on one process. Multiple servers would need a shared limiter. Both city and country must appear
in a title. The displayed date is when GDELT saw it. A timeout or no reliable match leaves a plain message.

Muted Chrome trial on 23 December 2026, using the first listed station with one fallback, measured the
playing event within about eight seconds. Test clicks in the 20-city batch were intercepted before reporting
to avoid artificial popularity. No audio was recorded.

* First station worked in Indianapolis, Toronto, Buenos Aires, Santiago, London, Paris, Rome, Tokyo, Chennai,
  Seoul, Cape Town, Nairobi and Ibadan (13/20).
* Bogotá, Sydney and Auckland recovered on the next station (16/20 overall).
* Mexico City, São Paulo, Berlin and Melbourne failed both in this run. Mexico City played in a separate
  browser run. This is a sample of availability from one network, not an uptime estimate.

## Flights

[OurAirports](https://ourairports.com/data/) publishes public domain CSVs nightly, without warranty or a commercial restriction. Run `npx tsx scripts/airports.ts` to rebuild the checked-in 30-airport snapshot (23 December 2026). The importer caches each file for a day and requires a large airport, open runway and two named endpoints with coordinates. The diagram is a local north-up approximation. Never use it for navigation.

[adsb.lol](https://www.adsb.lol/docs/open-data/free-adsb-api) is credited under [ODbL 1.0](https://www.adsb.lol/docs/privacy-license). Attribute adsb.lol, keep derivative databases open on the same terms and check current API access terms before commercial use. No warranty or guaranteed coverage. The anonymous allowance is 500 requests per day. This single-process prototype reserves at most 330 attempts per UTC day in local temporary storage, coalesces concurrent reads per field for 20 seconds, and rests after errors. A 429 rests for as long as its Retry-After header says, because adsb.lol also limits short bursts; a 403 rests for a day. A busy day can exhaust the allowance in under two hours. Several processes or hosts sharing an address would require coordinated limits.

Only the Flights screen drives rotation, one airport per ten minutes. Detailed samples come from a viewed airport or a seat within 28 km of a listed airport. Results under 30 minutes old rank by observed public aircraft with positions less than a minute old at sampling. A missing observation never counts as zero. No flight search, registration, owner, passenger, permanent trail or individual history. Coverage excludes blocked, military and privacy flags, known military patterns and non-airline-style callsigns. Unmarked aircraft cannot be classified with certainty. Navigation lights estimate bearing and elevation using reported pressure altitude, local forecast elevation or airport elevation, and up to 23 seconds of projected motion. Real camera pixels are left untouched.

Two distinct descending fixes aligned with the same end and moving toward it count as one approach. A later go-around is possible. Only times and runway ends appear in the 24-hour log. Restarting the process clears observations. See [the five private review candidates](WATCH-PLACES.md) for airport credits and pin sources. Airport pages are linked as references only, with no automated downloads, republication rights or commercial use of their media assumed. The SFO pin credits OpenStreetMap contributors under ODbL.

The optional local evaluation in `scripts/compare-approaches.ts` compares anonymous runway events with [OpenSky Network map states](https://openskynetwork.github.io/opensky-api/rest.html) for 30 minutes. [OpenSky terms](https://opensky-network.org/about/faq) restrict use. This is personal evaluation only. Obtain written authorization before commercial or operational use. Do not serve this data. A run uses 82 small-area calls from the anonymous 400-credit daily allowance and 82 adsb.lol calls. Do not repeat it on the same day or run it without checking both budgets. Both feeds use the same approach detector, so agreement tests coverage and timing, not independent confirmation of touchdown.
