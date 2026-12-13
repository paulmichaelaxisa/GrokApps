# Liam Words

Phone-first PWA for toddler word practice (picture & say it → Auslan Signbank video).

## Open

- Live: https://liam-words-paul.web.app
- Local: open `index.html` (service worker needs HTTP(S)).
- Phone: open that URL in Safari/Chrome, or Add to Home Screen.

## Words (v1.8)

Every word sits in at least one category besides All. Search still filters live within the selected group. Returning from a card restores the same group, search, and scroll position.

- Fruit: apple, banana, orange, grapes, strawberry, pear, watermelon
- Food & Drink: milk, water, eat, more, plus the fruit words
- Shapes: circle, square, triangle, star, heart
- Colours: red, blue, yellow, green, orange, purple, pink
- Family: mummy, daddy, baby, hug
- Animals: dog, cat, duck, bird
- Vehicles: car, truck, bus, train, plane
- Toys & Play: ball, book
- Clothes: shoes, hat
- Routines: sleep, bath, home
- Actions: go, stop, up, eat
- Talking: more, please, finished, help, bye, hug

Orange the fruit and orange the colour are separate cards (same spoken word, different pictures). They share one Auslan Signbank clip. A word may appear in more than one group (for example eat is in Food & Drink and Actions).

## Layout (v1.11)

- Phones keep the stacked layout (2-column word grid).
- Tablets: page widens up to 1440px; word grid is 4 columns in portrait, 5-6 in landscape.
- Tablet landscape: picture or Auslan video on the left, word and controls on the right, fitting the screen without scrolling.
- Service worker cache: liam-words-v14.

## Auslan note

**No in-app sign diagrams or invented tips.** The Auslan step plays a bundled official [Auslan Signbank](https://auslan.org.au/dictionary/) video. Sign videos: Auslan Signbank, auslan.org.au. CC BY-NC-ND 4.0. Always confirm with Liam’s therapists / teachers of the deaf.

## Stack

Zero-build static HTML/CSS/JS · bundled en-AU audio · PWA manifest + service worker
