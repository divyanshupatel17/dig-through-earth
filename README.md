# Dig Through Earth

**What's on the other side of you?** Pick a place, drill straight through the planet, and see exactly where you come out. Most people need a boat.

**[play.divyanshupatel.com/dig](https://play.divyanshupatel.com/dig)**

![Drilling from Chennai through the core to the South Pacific](docs/demo.gif)

| Dig from | Come out in | Closest city (15,000+ people) |
|---|---|---|
| Chennai | South Pacific Ocean, 1,600 km from land | Paita, Peru, 2,230 km |
| New York City | Indian Ocean, 1,070 km from land | Busselton, Australia, 1,140 km |
| Madrid | New Zealand, near the village of Weber | Palmerston North, 60 km |
| Singapore | Ecuador | Boca Suno, 130 km |

## How it works

1. **The other side.** Latitude changes sign, longitude moves by 180° and wraps. That is the whole trick.
2. **Land or water.** A point-in-polygon test against Natural Earth 1:50m land. In water, the smallest named sea that holds the point wins. On land, the country comes from Natural Earth borders.
3. **Nearest city.** A k-d tree over GeoNames places. It works on 3D unit vectors, so the poles and the date line need no special cases.
4. **Distance dug.** The straight line through the centre of the WGS84 ellipsoid: 12,756 km at the equator, 12,714 km at the poles.
5. **The planet.** One shader mixes satellite colour, relief, ocean shine, cloud shadows, air and city lights. The cut is a wedge that opens around the drill line, with procedural rock and metal on its two faces.
6. **The sound.** Every sound is made with the Web Audio API. There are no audio files.

Everything runs in the browser. There is no server and no analytics. The start point in a shared link is rounded to about 11 km and sits after the `#`, a part browsers never send over the network.

## Run it

```
npm install
npm run dev        # http://localhost:5173/dig/
npm test           # geography, search and the famous city pairs
npm run build      # output in site/dig
```

Browser checks with real taps need Google Chrome: `npm run preview`, then `node scripts/check.mjs http://localhost:4173/dig/`.

The data and textures are already in `public/`. To rebuild them, download the sources below into `raw/` (file names are at the top of each script) and run `npm run data`, `node scripts/build-islets.mjs` and `npm run textures` (Python with Pillow, NumPy and SciPy).

## Choices I made

- **Links use `#13.1,80.3,Chennai`, not `?from=`.** A query string would send the location to the host. A name in a link is only shown if it matches a real city within 30 km, so nobody can fake the text.
- **Link previews show one default image.** A picture per result would need a server that sees the location.
- **Names are specific.** You get "South Pacific Ocean" or "Tasman Sea", because that is what the map data says.
- **The crust is drawn thicker than it is.** At true scale, 35 km would be about one pixel. The labels show the real depths.
- **Tiny islands count.** The 1:50m map leaves out places like the Antipodes Islands, named for being nearly opposite London. "Nearest land" also checks about 5,000 small islands from the 1:10m map.
- **Lakes count as land,** as they do in the Natural Earth land layer.
- **Distances are rounded** to 10 km (5 km when close). The map has a scale of 1:50 million and should not pretend to be exact.
- **Packed textures.** Relief and ocean mask share one image, clouds and city lights another. A phone gets sharp colour, then 4K for under 2.5 MB. Desktops also get 8K colour.
- **The clouds are one real day,** 20 September 2023, taken from satellite photos. They are not live. The satellite day starts at the date line, so the clouds are blended there.
- **Reduced motion** gets a dig of about 3 seconds with no flight, shake or spin.
- **Slow devices** drop their pixel ratio step by step until the frame rate holds.

## Credits

- Cities: [GeoNames](https://www.geonames.org/) cities15000, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), trimmed to name, country, position and population
- Land, seas, countries and lakes: [Natural Earth](https://www.naturalearthdata.com/), public domain
- Colour: NASA [Blue Marble Next Generation](https://visibleearth.nasa.gov/images/73751), July 2004
- City lights: NASA [Black Marble 2016](https://visibleearth.nasa.gov/images/144898)
- Clouds: NOAA-20 and Suomi NPP VIIRS imagery from [NASA GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api)
- Relief: NOAA NCEI [global elevation mosaic](https://www.ncei.noaa.gov/products/etopo-global-relief-model)
- Type: [Bricolage Grotesque](https://github.com/ateliertriay/bricolage), SIL Open Font License
- Built with [three.js](https://threejs.org/) and [postprocessing](https://github.com/pmndrs/postprocessing)

Code is [MIT](LICENSE). Made by [Divyanshu Patel](https://divyanshupatel.com) ([@divyanshu_me](https://x.com/divyanshu_me)).
