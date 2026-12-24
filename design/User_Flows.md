# DawaCheck clickable prototype flows

## Main patient journey

```text
Home
  -> Search by brand or active ingredient
  -> Browse example results
  -> Open Medicine Details
  -> Compare exact-match alternatives + illustrative prices
  -> Open Pharmacy Map
  -> Filter by city, medicine and reported availability
  -> Select a pharmacy pin or list item
```

## Signed-in concept journey

```text
Medicine Details -> Save medicine -> Demo account dialog
  -> My Dashboard -> Saved medicines -> Medicine Details

My Dashboard -> Report Stock / Report Overcharging
  -> Enter example fields -> Save to browser storage
  -> My Dashboard -> Demo report history
```

## Other navigation

```text
Home -> Health Guides -> Guide article
Home -> About / Disclaimer
Footer -> City Insights / Report Overcharging / Admin preview
```

## Scope mapping

| Requirement area | Prototype coverage | Production status |
|---|---|---|
| Search by brand and ingredient | Example dataset + search form | No fuzzy search engine/database |
| Medicine data | Product details + fictional prices | No DRAP-verified price sources |
| Equivalent sorting | Strict ingredient/strength/form match, price per unit | Clinical validation absent |
| Community stock map | Interactive abstract map, city filters, timestamps | Not real geolocation or stock |
| User accounts | Temporary local demo account | No OTP, security, or server |
| Stock and overcharge forms | Browser-only demo submissions | No real upload/moderation |
| Saved medicines | localStorage save/remove | No real email alerts |
| Admin | UI mockup of CSV and moderation | No real authorization |
| Guides and statistics | Editorial / conceptual pages | No real anonymized public data |
| English and Urdu | Key navigation/hero translations | Full translation/RTL pending |

**Clinical / ethical boundary:** All prices and brands are examples, not official data. This is not a medical, pharmacy or government service. Never change prescribed treatment based on a price comparison prototype.
