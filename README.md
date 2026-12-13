# SWADE Fear Checks

Fear checks for [Savage Worlds Adventure Edition](https://gitlab.com/peginc/swade) in Foundry VTT: roll them, call for
them from a creature and resolve a failed check, with the system's rolls or with Better Rolls 2.

- **Fear Check action.** One Spirit roll per Fear penalty of the source (none, −1 … −6). It is added to actors
  automatically (setting: none, player characters, plus Wild Card NPCs, or everyone) and marked as a favourite.
- **Calls for Fear checks.** Creatures' Fear abilities get the action *Call for Fear Check* with the creature's penalty.
  It posts a card to chat; its button rolls the Fear check of the selected tokens (or the player's character).
- **After a failure.** *Fear: Nausea* and *Fear: Terror* (buttons on the roll card, actions of the Fear Check, macros)
  apply the consequences: Shaken, Fatigue, Panicked (with an immediate running die roll), and a roll on the Fear Table
  whose result is applied too (statuses, Phobia, Heart Attack, Adrenaline Surge). Results it cannot apply are named in
  chat.
- **Bonuses and penalties.** Brave, Timid and Fearless are recognised by their SWID. Any Active Effect can count for
  Fear checks only: tick *Fear checks only* on its *Details* tab, and its Spirit modifiers are checked on Fear checks
  and left out of every other Spirit roll, for example an effect given by a scene region.

The journal *Fear Checks* in the compendium *Fear: Journals* explains it all. *Configure Settings → SWADE Fear Checks*
switches it off (which also removes what the module added to actors) and chooses the Fear Table.

No other module is needed. The Fear Table of an active core rules module (*Pathfinder for Savage Worlds* before
*Savage Worlds Adventure Edition*) is used automatically; any other table is chosen in the settings. Without a table
the module rolls d20 itself, applies the result and names it in chat. A custom table's results are applied only if
the setting says so, and only by row: exactly 10 rows in the order of the core rules (Adrenaline Surge, Distracted,
Vulnerable, Shaken, The Mark of Fear, Frightened, Panicked, Minor Phobia, Major Phobia, Heart Attack).

## Installation

In Foundry's *Install Module* dialog, paste this manifest URL:

```
https://github.com/eXaminator/swade-fear-checks/releases/latest/download/module.json
```

Requires Foundry VTT v14 and SWADE 6.

The latest build of `main` (not a release) is available as the pre-release *nightly*:
`https://github.com/eXaminator/swade-fear-checks/releases/download/nightly/module.json`.

## Development

```sh
npm ci
npm run check   # type check
npm run build   # into dist/
```

`npm run deploy` builds and copies the module to `$FOUNDRY_MODULES_DIR/swade-fear-checks`, `npm run watch` rebuilds it
there on every change (copy `.env.example` to `.env.local`). Foundry keeps the compendiums of a running world open:
deploy changed packs with the world stopped.

`npm run dev` starts a Vite dev server that proxies the Foundry server at `$FOUNDRY_URL`. Open Foundry **through the
dev server URL** (set `DEV_ALLOWED_HOSTS` if you open it under another host name than localhost): this module is served by Vite (changes reload the page), everything else comes from Foundry. Run
`npm run deploy` once first so Foundry knows the module and its packs (and again after changing `module.json` or the
packs).

The Paseo config (`paseo.json`) exposes the same as workspace scripts: `dev` (service, deploys first and then starts
the proxy), `deploy`, `watch` and `check`. The dev server listens on the
service port Paseo assigns (`$PASEO_PORT`, on `$HOST`) and prints its URL (host name from `DEV_PUBLIC_HOST`); a port
range in Paseo's config (`worktrees.servicePorts.range`) that the browser reaches makes it reachable directly.

## Releases

Commits follow [Conventional Commits](https://www.conventionalcommits.org/). On every push to `main`, release-please
keeps a release PR up to date (version and `CHANGELOG.md`); merging it creates the release with `module.json` and
`module.zip` attached. Every push to `main` also updates the pre-release `nightly`.

## License

[MIT](LICENSE)
