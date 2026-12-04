# Game Herder

Local Tampermonkey userscripts for browser games. Each script is installed separately.

| Game | Userscript | What it does |
| --- | --- | --- |
| [Series of Tubes](https://seriesoftub.es/) | [series-of-tubes.user.js](series-of-tubes.user.js) | Read cash, quote PoPs, and optionally buy new PoPs while keeping a cash reserve. |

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
against 5.10.1); it cannot quote if a later version removes them. It uses the game's normal build action when you enable automatic purchases, including
its standard router configuration and normal save behavior.

### Automatic PoP purchases

- **Minimum cash to keep** selects the reserve left after automated spending:
  $50k (default), $500k, $5m, $50m, $500m, $1b, or $5b.
- **Only take actions when the company is profitable** optionally requires monthly
  revenue to exceed monthly costs before any automated purchase. Break-even,
  losses, or unavailable financial data pause purchases until profit is positive.
  This checkbox defaults to off and its preference is saved.
- **Buy PoPs in** selects one continent or **Any continent**.
- Check **Automatically buy and equip the next PoP** to enable purchases; uncheck it to stop.
  It starts off on each page load and turns off when a different network is loaded.
- Every second, Herder considers the first eligible unowned city in the game's
  default **Room to grow** order: most potential eyeballs, then city name.
  It waits until that city's full startup cost plus your reserve is available,
  rather than buying a cheaper city further down the list. At most one PoP is
  bought per check, even with the panel collapsed.
- Off-map cities and cities requiring a China licence you don't own are skipped.
  After buying a PoP and its configured standard routers, Herder attempts a
  generator, a second metro site, then an IX, in that order. Cash reserve and
  profitability are checked again before each purchase, using updated financials.
  Only affordable upgrades are installed; skipped upgrades are not retried later.
  The game's rules exclude IX founding at sites with an existing exchange and
  at China sites. Broadband, links, transit, and licences still need to be arranged separately.

Reserve, continent, and profitability preferences are saved in browser local storage. A purchase
or quote failure stops auto-buy; review the game before enabling it again.
Puzzle and Architect modes are excluded. Automated actions use the game's quiet
operations helper to preserve your selected site, detail tab and confirmation,
then refresh and save after the view is restored.

Run the simulated game and UI checks with `node --test tests/series-of-tubes.test.js`.
