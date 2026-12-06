# Quaddicted Timeline

An interactive [vis-timeline](https://github.com/visjs/vis-timeline) of Quake packages from
[Quaddicted.com](https://www.quaddicted.com/), powered by the
[Quaddicted API v1](https://www.quaddicted.com/api/v1/). All data is fetched client-side;
there is no backend.

Data and screenshots are by [Quaddicted.com](https://www.quaddicted.com/) and are credited
prominently in the page header, as required by the API's usage terms.

## Features

- One timeline item per package (Quake, any game mode), sorted by release date.
  Packages without a release date are clustered at the start of the timeline.
- "Title by Author(s)" items — up to three authors, "Various" if more.
- Hover for details: title, authors, release date, type, game mode, map size, themes,
  description.
- Click to open the package's canonical page at Quaddicted.com.
- Color items by `type`, `game_mode`, or any custom tag
  (`theme` colors by theme value, `theme=base` highlights only matching packages).
- Toggle a thumbnail mode using the *The Marcher Fortress* screenshot as placeholder
  image (loaded lazily).
- Free-text API filter, e.g. `+tags:"theme=base" -tags:"type=mod" +authors:negke`.

## Development

```sh
npm install
npm run dev
```

## Production build

```sh
npm run build
```

The static site is output to `dist/`. Serve it with Caddy:

```sh
caddy run
```

Adjust the site address in the `Caddyfile` to your domain (or `:8080` for local testing).
