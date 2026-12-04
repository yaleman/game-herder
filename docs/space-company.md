# Space Company Automonkey

Ported from `~/Projects/dotfiles/spacecompany.js` and its 146 regression tests.
The automation logic is retained: resource recovery and energy budgeting,
research, producers, storage, wonders, rockets, exploration, interstellar
progression, Dyson construction, and optional Auto EMC.

## Supported game

[Original Space Company](https://sparticle999.github.io/SpaceCompany/).
Prior local project notes identify
[`sparticle999/SpaceCompany`](https://github.com/sparticle999/SpaceCompany/blob/gh-pages/index.html)
as the native game source. The repository API's `homepage` field was checked on
2026-12-04 and lists `http://sparticle999.github.io/SpaceCompany`.
Both HTTP and HTTPS are matched, only under `/SpaceCompany/`, in the top frame.
This establishes the original game's origin; James's current browser URL was
not inspected. Other forks and hosts require separate compatibility checks.

## Install and use

1. Create a new Tampermonkey userscript and replace its contents with
   `space-company.user.js`, then save.
2. Open or reload the supported game. Wait for its normal game tabs to load.
3. Open the **Automonkey** tab. **Automation enabled** starts unchecked.
   Check it to begin purchases, research and progression on the next one-second tick.
4. **Auto EMC** is a separate opt-in. Choose a resource and check its box to
   convert spare energy. Uncheck both boxes to stop all automation.

Opening the game, installing, reloading or reinjecting the script leaves both
checkboxes off. Only the minimum energy runway setting persists in localStorage
(`automonkey.minimumEnergyRunwayHours`); enable choices never persist.
Automation errors stop both modes. Auto EMC errors stop its mode independently,
as in the original script. Leaving the page cancels its timers.

The script requests Tampermonkey's page context (`@grant none`, `@sandbox raw`)
because it uses the game's globals directly. It loads no external code and
starts no server. Tampermonkey/browser settings must allow userscripts to run.

## Verification

Run from `~/Projects/game-herder`:

```sh
node --check space-company.user.js
node --check tests/space-company.test.js
node --test tests/space-company.test.js
```

The suite retains all 146 original cases and adds six userscript entry tests:
full-source loading, DOM creation and checkbox handlers, no purchases before
opt-in, independent Auto EMC, delayed game readiness, page exit cleanup,
reinjection and origin/frame restrictions. Tests use an isolated VM and DOM/game
fixtures; they do not connect to a real save.

Tampermonkey installation, browser injection, Bootstrap tab rendering and live
game compatibility were not tested. No script was installed in James's browser,
no live save was opened, no service was started, and nothing was pushed.
