# AUD ⇄ IDR Converter

Phone-first Australian Dollar ↔ Indonesian Rupiah currency converter with bank fees, FX spread, interest rate modes, preset comparison, cost breakdown receipt, and offline support.

## Features
- **Forward (AUD → IDR)** and **Reverse (IDR → AUD price check)** conversion with 200 ms cross-fade swap.
- **Bank & FX fees:** percentage FX fee, fixed/ATM fee in A$ or Rp, and exchange-rate markup/spread %.
- **Interest rate modes:** Daily simple (actual/365) and Monthly compound, with Days or Months period.
- **Compare options:** Ranks saved presets by total cost, highlights the cheapest option, and shows total savings.
- **Presets & rate settings:** Add/edit/delete custom presets, manual board-rate override, cached offline rate fallback, and display rounding (Rp 1.000 / 5c AUD).
- **Cost breakdown:** Receipt-style itemized breakdown with Copy summary and Share.

## Running tests
```bash
node test/unit.test.js
node test/e2e.test.js
```
