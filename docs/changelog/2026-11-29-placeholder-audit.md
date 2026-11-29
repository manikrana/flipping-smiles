# Placeholder audit: no raw {{hero_…}} tokens on a real order

Story text can carry five placeholders: `{{hero_name}}`, `{{hero_he}}`, `{{hero_him}}`, `{{hero_his}}` and `{{hero_himself}}`. Every place that shows token-bearing text (titles, subtitles, dedications, descriptions, page text, back-cover tagline) was checked in both apps. #11 fixed the studio titles and the PDF cover, spine and title page. This change fixes the rest.

## Fixed here
| Where | Who sees it | Fix |
|---|---|---|
| Store "payment confirmed" page (single order and cart) | Customer | Title filled with the child's name |
| Printed back-cover tagline (PDF) | Customer | Personalized |
| Store homepage demo-book title | Visitors | Book's sample name |
| Book descriptions (book cards, book page) | Visitors | Sample name; pronouns resolved |
| Store `fillHeroName` | Everywhere it is used | Resolves all five placeholders, not just the name |
| Studio analytics, studio cast-character page | Admin (template views) | Shows `[Child's name]` |

## Already clean (verified)
- Text drawn onto page images, and story text in the PDF (`personalizeText`)
- Dedication page, cover subtitle and spine subtitle (PDF)
- Store order page, cart, shipping email, studio admin and customer emails (#6, #8, #11, Rohit's fulfillment email)
- Gelato order (no titles sent) and Stripe payments (no description sent)
- Gemini prompts: pronouns resolved, and the name deliberately replaced with "the hero"

## Still showing tokens on purpose
The studio's story/template editor (`/stories`), where the placeholders are what is being edited.
