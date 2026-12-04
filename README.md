# Game Herder

Local Tampermonkey userscripts for browser games. Each script is installed separately.

| Game | Userscript | What it does |
| --- | --- | --- |
| [Series of Tubes](https://seriesoftub.es/) | [series-of-tubes.user.js](series-of-tubes.user.js) | Read cash, check PoP ownership, and quote a new PoP by city. |

## Series of Tubes

1. In Tampermonkey, create a new userscript, replace its contents with
   `series-of-tubes.user.js`, and save. Reload the main game page.
2. Start or load your network and open **Game Herder** in the bottom-left corner.
3. Enter a city name or code (e.g. Brisbane or BNE). Pick a suggestion if two
   cities share a name. **Refresh** rereads the current network on demand.

The quote is the up-front amount shown by the game for a normal build, including
configured standard routers. It doesn't include the monthly bill or a prerequisite
licence. Puzzle/Architect budgets use different pricing, so only cash and ownership
are shown there. The script reads the published game's live page bindings (checked
against 5.10.1); it cannot quote if a later version removes them. It does not
click game controls, send requests, buy anything, or write game saves.
