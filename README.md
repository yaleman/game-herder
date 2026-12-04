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
against 5.11.0); it cannot quote if a later version removes them. It uses the game's normal build action when you enable automatic purchases, including
its standard router configuration and normal save behavior.

### Automatic PoP purchases

- **Minimum cash to keep** selects the reserve left after automated spending:
  $50k (default), $500k, $5m, $50m, $500m, $1b, or $5b.
- **Only take actions when the company is profitable** optionally requires monthly
  revenue to exceed monthly costs before any automated purchase. Break-even,
  losses, or unavailable financial data pause purchases until profit is positive.
  This checkbox defaults to off and its preference is saved.
- **Buy PoPs in** selects one continent or **Any continent**.
- Check **Automatically buy, connect and maintain PoPs** to enable purchases; uncheck it to stop.
  It starts off on each page load and turns off when a different network is loaded.
- Every second, Herder considers the first eligible unowned city in the game's
  default **Room to grow** order: most potential eyeballs, then city name.
  It waits until that city's full startup cost plus your reserve is available,
  rather than buying a cheaper city further down the list. At most one PoP is
  selected by this ranking per check, even with the panel collapsed. Fibre builds
  may create up to two additional destination PoPs.
- Off-map cities and cities requiring a China licence you don't own are skipped.
  After buying a PoP and its configured standard routers, Herder attempts a
  generator and a second metro site, then the nearby-link cycle, then IXs. Cash reserve and
  profitability are checked again before each purchase, using updated financials.
  Only affordable upgrades are installed; skipped generators and second sites
  are not retried later.
  The game's rules exclude IX founding at sites with an existing exchange and
  at China sites. Broadband, transit, and licences still need to be arranged separately.
- For each newly selected PoP, Herder shortlists the **five nearest buildable
  cities** by the game's geographic distance, then orders up to **two new land
  dark-fibre routes** within that shortlist. It skips sea routes, routes the game
  forbids, and already linked pairs. It never searches beyond the five to fill
  the quota. Destination PoPs are bought if needed, including standard routers,
  and get the same generator/second-site/IX attempts without recursive expansion.
  The continent filter applies to the primary PoP, not these nearby destinations.
- Fibre is owned terrestrial construction using the highest-channel-count line
  system currently unlocked (C+L, ROADM, then Lite). The full quote includes
  digging, line system, amplifiers and any destination PoP/standard routers.
  Cash and profit are rechecked for each order. Construction takes the game's
  normal lead time; optical channels are not installed automatically, so these
  routes still need lighting before carrying traffic.
- The **first startup check** scans existing owned PoPs for missing land links.
  With automation off it only reports gaps. Enabling automation repairs existing
  sites before new expansion or IX spending, and repeats the scan each second.
  A site needs at least two distinct land-fibre neighbours; links in either
  direction and links under construction count. Parallel links to one city count
  as one neighbour. The same five-nearest shortlist and duplicate checks apply.
  Unaffordable or blocked routes are revisited on later passes.
- Existing-site repair runs in bounded batches of up to five link orders and
  twenty underlinked site checks per tick. A scan continues across ticks before
  expansion and IX spending resume. Newly created endpoints join later scans,
  so a timer tick never recursively expands the whole network.
- While automation is enabled, IX maintenance scans owned PoPs each second and
  makes up to **five IX purchases per tick**, skipping completed or blocked sites
  immediately. A rotating cursor continues through the network across batches.
  New PoPs finish their nearby-link attempts before any IX purchases. It starts
  an owned IX where allowed, otherwise joins or upgrades the city's **main local
  Internet exchange** to the fastest single-port tier its current router supports.
  Extra exchanges are ignored, existing LAG counts are preserved, and no LAG
  members are added. The reserve, profitability requirement, and router port
  availability apply. Negotiated local IXs use their actual quote without haggling;
  unaffordable or temporarily blocked sites are reconsidered on the next scan.

Reserve, continent, and profitability preferences are saved in browser local storage. A purchase
or quote failure stops auto-buy; review the game before enabling it again.
Puzzle and Architect modes are excluded. Automated actions use the game's quiet
operations helper to preserve your selected site, detail tab and confirmation,
then refresh and save after the view is restored. Automation waits while a game
dialog or manual link build is open.

Run the simulated game and UI checks with `node --test tests/series-of-tubes.test.js`.


### Cancel all transit

**Cancel all transit connections…** asks for explicit confirmation showing the
number of transit connections and warning that Internet reach may be lost. Cancel
the prompt to leave them unchanged. Confirming uses the game's normal transit
cancellation action for each connection, preserving your selected site and tab,
then refreshes and saves once. This manual button works with automation off and
is disabled when there are no transit connections or the game API is unavailable.
It does not cancel IX ports, PNIs, or fibre links. If a cancellation fails, the
batch stops and reports how many completed; review the game before retrying.
