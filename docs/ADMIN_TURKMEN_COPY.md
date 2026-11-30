# Turkmen admin wording

Reviewed on 2026-11-29: the full 2,203-entry source catalog, keyed navigation,
order-board and delivery labels, and the analytics, catalog and notification
catalogs. This is a manual copy review, not a native-speaker certification.

## Terms and meaning

| Concept | Turkmen | Usage |
| --- | --- | --- |
| Order | Sargyt | Never use `tertip` for an order. |
| Menu dish | Tagam | Use the same noun in catalog, orders and recipes. |
| Warehouse / stock balance | Ammar / galyndy | `Ätiýaçlyk` means stock held in reserve. |
| Ingredient | Düzüm bölegi | Recipes and ingredient management. |
| Stock receipt / write-off | Girdeji / hasapdan aýyrmak | Receipt of goods is distinct from a printed receipt. |
| Receipt / receipt printer | Çek / çek printeri | Never translate receipt as an inspection or revenue. |
| Shift | Iş çalşygy | Accounting and courier shifts. |
| Available courier | Boş kurýer | Available for work; not free of charge (`mugt`). |
| Cash handoff | Nagt puly tabşyrmak | Courier/operator handing over cash, not refunding a customer. |
| Unit cost | Özüne düşýän gymmaty | Distinct from the selling price. |
| Physical lot | Önüm tapgyry | Incoming lots, processing and stock movements. |
| Storage recount | Tükelleme | Physically count stock and reconcile its balance. |
| Permissions | Giriş rugsatlary | Role-based page access. |
| Analytics | Seljerme | Customer demand and application events. |
| Mass notification | Köpçülikleýin habar | Delivery results do not prove each device received it. |

Use infinitives for action labels (`Ýatda saklamak`, `Üýtgetmek`, `Öçürmek`),
polite imperatives for instructions (`giriziň`, `saýlaň`, `barlaň`), and neutral
progress/error wording (`Ýüklenýär…`, `ýükläp bolmady`). Keep validation limits
and comparison direction exact: `iň köp` is a maximum, `azyndan` a minimum.
Translate complete parameterized sentences so Russian word order does not
determine Turkmen grammar. Do not translate API enums, identifiers, customer
names, catalog data, addresses or customer-entered comments.

Official Turkmen usage of `ykjam programma`, `töleg` and `elektron çek` can be
found in the [state news article on digital banking](https://www.turkmenistan.gov.tm/tk/habar/95410/bank-hyzmatlarynyn-sanlylasdyrylmagy-ykdysady-osusin-mohum-serti).

Regression checks cover misleading operational translations, minimum/maximum
limits, placeholders, complete map sentences and consistency between the keyed
core catalog and legacy source translations. These checks complement manual
language review; absence of Cyrillic alone is not a correctness check.
