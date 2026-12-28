# Projects Dep. Selection Tool

A web page that guides an engineer from a few questions about a liquid and a duty to a **preliminary** specification. It covers storage tanks, mixing tanks, reactors, pumps, pipes and instruments. It gives sizes, checks, drawings (also DXF), a bill of quantities, an instrument list and an enquiry for suppliers. English and Arabic.

**Preliminary sizing only. It claims no compliance with any standard, and no outside engineer has checked it. A qualified designer must check every result before purchase or construction.**

## Use it
Open `index.html` in a browser, from the web address or from a folder. From the web address it can also be installed on a phone or PC and then works without internet.

## Screenshots
- [Start page](screens/start.png)
- [Guided mode on a phone](screens/guide.png)
- [Result of an example tank](screens/result.png)
- [The same page in Arabic](screens/arabic.png)

![Result](screens/result.png)

## Build
Python 3 only, no packages. The page is one file so that it also opens from a folder or a phone. The source is separate modules in `src/`.

```
python3 build.py           # src/ to dist/
python3 build.py --check   # also: is the published page exactly this source?
```
To publish: copy the content of `dist/` over the files at the top of this folder and commit both.

| Module | Work |
|---|---|
| `engine.js` | Mixing, shaft, motor, tank geometry |
| `vessel.js`, `standards.js` | Tank strength, materials, corrosion |
| `plant.js` | Pipes, pumps, instruments, vents, heat |
| `cip.js`, `cipsim.js` | Cleaning plan and its moving picture |
| `valid.js` | Checked range of each method |
| `model.js` | Joins the parts, open points, release status |
| `guide.js`, `adv.js`, `app.js` | Screens |
| `report.js`, `drawings.js`, `charts.js` | Papers |
| `geom3d.js`, `view3d.js`, `sim.js` | 3D view and flow picture |
| `ar*.js` | Arabic |

## Test
```
for f in tests/*.test.js; do node "$f" || break; done
node validation/validate.test.js     # comparison with published values
```
Node 18 or newer, no packages. Two tests need a browser: `pip install playwright`, `playwright install chromium`, `python3 build.py`, then `python3 tests/v6_link.py` and `python3 tests/v61_repo.py`. GitHub runs the build check and the node tests on every push. The tank shapes in the tests are invented.

`validation/REPORT.md` says what was compared, what fails and what is not known.

## Limits
- Sizes: tank diameter 0.4 to 12 m, shell height up to 20 m, metal at the temperatures of the stress table. The report has a table "Valid for" for each project.
- Not covered: final code calculation, nozzle loads, local bending at the legs, fatigue, plastic tank strength, jacket design by a maker.
- Not tested: a real iPhone or Android phone, Safari, a CAD program for the DXF file.
- Zone values for earthquakes are for Egypt only. Prices are entered by the user.

## Privacy
- There is no server and no tracking. Projects stay in the browser of the device. They are not encrypted.
- A shared link contains the project name and all design inputs. Anyone who has the link can read it.
- Recipes are never in this repository or in the page. The page can open an encrypted recipe file that the user keeps.

## Licence
Not decided. See `LICENSE`.
