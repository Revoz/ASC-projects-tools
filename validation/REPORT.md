# Validation report

Preliminary sizing tool. **No compliance with any standard is claimed. No outside engineer has checked or signed it.** The comparisons were made with software (AI) agents, which can make the same mistake twice.

Run it: `node validation/validate.test.js`. All rows with source and link: `data.json`. The numbers below were counted when this folder was made.

| Rows | Number |
|---|---|
| Outside value, inside the allowed difference | 94 |
| Own second method, inside | 32 |
| Same constant or fitted points, inside | 51 |
| Outside the allowed difference, listed below | 8 |
| Could not be compared | 13 |
| **All** | **198** |

- **Outside value** is independent proof: a measurement, or a worked example that somebody else published.
- **Own second method** is a different calculation by the same developer. **Same constant** only shows that a number was typed correctly.
- 74 of the 102 outside values accept a difference of 20 % or more, because published mixing data differ that much. Passed means inside the allowed difference, not exact.
- The full set of the developer has more rows ("checked" table on the help page of the tool). Rows that use private drawings or tanks, or that only repeat a table of a standard, are not in this folder.

## Rows that fail
They stay in the test so that a change cannot pass without notice.

| Row | Source | Tool | Why it is kept |
|---|---|---|---|
| Np sawtooth, turbulent (A4) | 0.08 - | 0.30003 | disperser power number at the upper end of the published range |
| Shear rate constant ribbon (A11) | 27 - | 19 | ribbon shear constant: sources disagree, side with more power kept |
| Blend time, revolutions to 95 % (A14-300) | 51.1 rev | 30.285 | small tank test disagrees with two correlations; range shown |
| Blend time, revolutions to 95 % (A14-750) | 67.5 rev | 30.285 | small tank test disagrees with two correlations; range shown |
| Pipe pressure loss (C3) | 990.6 kPa | 1052.3 | published friction factor read low from a chart |
| Ribbon, turns to 95 % by heat pulse (B-Rib-BME) | 255 rev | 58.719 | one ribbon study is 4 times longer than seven others; range is no guarantee |
| Disperser power number (D-1) | 0.11 - | 0.30013 | disperser power number at the upper end of the published range |
| Inside coefficient, jacketed tank, disc turbine (H-2) | 1823 W/m2K | 2240.3 | the example does not follow its own formula; +/-30 % stated on the time |

## Not verified
Cone under vacuum (one exponent could not be read in the source). Blend time of anchors. Power of the curved blade and of the spiral: no published data, measure the motor current. Heat of the LABSA reaction. The full pump viscosity example. Spray flow above 3 m diameter. Measured blend times come from tanks of 0.1 to 0.3 m diameter; larger tanks are scaled up.

## Next proof
A qualified engineer checks designs by hand, and motor readings from running mixers are compared.
