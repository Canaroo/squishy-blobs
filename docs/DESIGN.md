# Squishy Blobs: game design v0.2 (draft for approval)

Turns the squish toy into a small care game: hatch a blob, keep it fed and rested on your real
phone clock, watch it grow a personality, add a friend, raise them to five hearts, welcome a tiny
third blob, and keep the trio forever as a collectible card.

Decisions already made:

| Topic | Decision |
| --- | --- |
| Strikes | **Forgiving.** A strike only when a whole meal window or bedtime passes untended. A full day of good care heals one strike. Warnings before every strike. |
| Time | **Real phone clock** for players, plus a **hidden fast mode** for testing (1 day ≈ 10 min). |
| Shelf trios | **Playground only.** Blobs pulled off a card have no needs and can't poof. |
| Max on screen | **Three blobs**, always. |

---

## 1. Core loop

```
 hatch ─► daily care (3 meals + bedtime) ─► blob grows a little each good day
   ▲                                           │
   │                                   day 4: gift box ─► second blob
   │                                           │
   │                            play together ─► hearts 0…5
   │                                           │
   │                                5 hearts ─► tiny third blob (the best friend)
   │                                           │
   └──── start over ◄── save trio as a card ◄──┘          (3 strikes ─► poof ─► start over)
```

A run ends one of two ways: you **save the family as a card** (a win) or **every blob poofs**
from neglect. Either way you go back to three eggs.

---

## 2. Game states

```mermaid
stateDiagram-v2
    [*] --> ChooseEgg: first launch / new run
    ChooseEgg --> Hatching: tap an egg 3×
    Hatching --> RaisingOne: other two eggs puff away
    RaisingOne --> GiftReady: morning of day 4
    GiftReady --> RaisingTwo: unwrap gift box
    RaisingTwo --> BestieEgg: pair reaches 5 hearts
    BestieEgg --> RaisingThree: tap the glowing bubble
    RaisingThree --> CardReady: trio together for 1 full day
    CardReady --> Shelf: save as card
    Shelf --> ChooseEgg: start a new run
    Shelf --> Playground: pull a card's blobs out
    Playground --> Shelf: put them back
    RaisingOne --> ChooseEgg: last blob poofs
    RaisingTwo --> RaisingOne: one blob poofs
    RaisingThree --> RaisingTwo: one blob poofs
```

Each blob has its own needs state:

```mermaid
stateDiagram-v2
    [*] --> Awake
    Awake --> Hungry: meal window opens
    Hungry --> Awake: fed
    Hungry --> Awake: window ends unfed (+1 strike, sad face)
    Awake --> Sleepy: bedtime window opens
    Sleepy --> Asleep: tucked in
    Sleepy --> Asleep: window ends (+1 strike, falls asleep grumpy)
    Asleep --> Awake: wake-up time
    Asleep --> Awake: poked awake (grumpy, mood dips, no strike)
    Awake --> Napping: nap time (nappers only, optional)
    Napping --> Awake: nap ends
    Awake --> Poofed: 3rd strike
```

---

## 3. Time of day

The scene follows the phone clock: soft pink **dawn**, bright **day**, orange **dusk**, deep
blue **night** with a little lamp glow and twinkling stars. Sleeping blobs close their eyes, breathe
slowly, puff tiny Z bubbles and snore softly.

### Meals (three a day)

| Meal | Window |
| --- | --- |
| Breakfast | 6:00 – 10:00 |
| Lunch | 11:30 – 14:30 |
| Dinner | 17:00 – 21:00 |

Early birds' windows start an hour earlier and night owls' an hour later. You can feed any time in
the window. Feeding outside a window gives a snack: the blob is happy but it doesn't count as a meal.

**Feeding:** tap 🍓 → a tray of four foods slides up → drag one onto the blob. It opens wide,
chomps (squish + chew sound), swells a tiny bit, then settles. Liked food: hearts and a happy
wiggle. Disliked food: still counts as a meal, but it pulls a face and its mood dips.

Foods: 🍓 Berry · 🍬 Jelly bean · ☁️ Cloud puff · 🍯 Honey drop · 🥬 Crunchy leaf ·
🧊 Ice pop · 🍪 Cookie · 🌶️ Spicy pepper

### Sleep

Each blob has a sleep type. When it gets sleepy (yawns, droopy eyes), tap 🌙 or drag the little
blanket onto it to tuck it in. The bedtime window is two hours: miss it and the blob nods off on
its own, grumpy, with a strike. It wakes up by itself in the morning. Nappers get drowsy at
midday; a skipped nap only makes them cranky (mood dips, no strike).

| Sleep type | Bedtime window | Wakes | Nap |
| --- | --- | --- | --- |
| Early bird | 19:30 – 21:30 | 6:00 | – |
| Regular | 21:00 – 23:00 | 7:30 | – |
| Night owl | 23:00 – 1:00 | 9:00 | – |
| Napper | 21:00 – 23:00 | 8:00 | 13:00 – 14:30 |

### Strikes (forgiving)

- **Four checkpoints a day:** breakfast, lunch, dinner, bedtime. Missing one is one strike.
- **Warnings first:** 30 minutes before a window closes, the blob looks over at you, its icon
  pulses, and a soft chime plays (only if the app is open).
- **Healing:** a "good day" (all four checkpoints met) heals one strike the next morning.
- **Two strikes:** the blob looks pale and droopy; the card shows "⚠ one more miss and Wibble will
  float away".
- **Three strikes:** a goodbye moment. The blob waves, a puff of smoke, and "Wibble floated off
  to find a new home." Never "died".
- **Coming back after time away:** on opening, the game replays the missed checkpoints, then shows
  a gentle summary ("You missed lunch and bedtime yesterday") before applying strikes.
- **No push notifications in v1.** Web notifications on iPhone only work for home-screen apps; this
  could be added later.

---

## 4. The blob card (bottom of the screen)

Collapsed, it's a slim bar. Tap it, or swipe up, to see the full card.

```
┌──────────────────────────────────────┐
│ 🍓 lunch in 40m   🌙 bed 21:00   ●●○  │  ← collapsed bar (needs + strikes)
└──────────────────────────────────────┘

┌──────────────────────────────────────┐
│  JELLY WOBBLER            Day 3 ✨   │
│  Wibble  ✏️                          │
│  ─────────────────────────────────── │
│  ⭐ Special   Ripples travel all the │
│              way round when poked    │
│  🎈 Does      Wobbles to any shake   │
│  💖 Likes     🍓 berries, 🍬 beans,   │
│              gentle shakes           │
│  😖 Dislikes  🌶️ spicy, big drops     │
│  🌙 Sleep     Regular · bed at 21:00 │
│  🧠 Traits    Ticklish · Foodie       │
│  ─────────────────────────────────── │
│  Mood 😊   Strikes ●○○   Grown +10%  │
└──────────────────────────────────────┘
```

Players can rename blobs and pick a pronoun (she / he / they / it). Default: the species name and
"they".

### Starting personalities

| Blob | Sleep | Special | Likes | Dislikes |
| --- | --- | --- | --- | --- |
| **Wibble** (jelly) | Regular | Ripples all the way round | 🍓 🍬, gentle shakes | 🌶️, big drops |
| **Boing** (rubber) | Early bird | Super hops | 🍪 🧊, being flung high | 🍯 (too sticky to bounce), sitting still |
| **Mochi** (dough) | Napper | Keeps dents, splats flat | ☁️ 🍯, slow squeezes | 🌶️, being flung |
| **Gloop** (slime) | Night owl | Sticks and stretches | 🍯 🍬, long stretches | 🧊 (goes stiff), shaking |
| **Puffle** (puffer) | Regular | Inflates, zooms when popped | 🧊 🍓, quick taps | 🌶️ (instant puff), hard squeezes |
| **Zing** (crystal) | Night owl | Shimmers and chimes | 🧊 🍬, tapping rhythms | 🍪 (crumbs!), drops |
| **Splort** (splitter) | Regular | Splits in two and merges | 🍪 🍓, company | ☁️, being alone |
| **Peep** (shy) | Early bird + nap | Scoots away, blushes | 🥬 🍓, quiet holds | 🌶️, loud shakes |

The three eggs are three different random species. Each egg's pattern hints at the colour inside.

---

## 5. Growing up (daily change)

Every morning after a good day (or 3 of 4 checkpoints), the blob grows one step, shown with a
short "Day 3!" moment: a spotlight, the change happening live, and a line like *"Boing got a
little bouncier!"*.

| Growth kind | Effect | Cap |
| --- | --- | --- |
| Bigger | +5% size | +25% |
| Bouncier | +0.04 bounce, higher idle hops | +0.15 |
| Wobblier | less damping, longer jiggles | 3 steps |
| Funnier | learns a **quirk**: spin, tongue blep, giggle fit, wiggle dance, sneeze puff, hiccups, snore bubbles, peek-a-boo | 4 quirks |

**Traits** come from how you play (counted all day, shown on the card from day 2):

| You mostly… | Trait it develops |
| --- | --- |
| fling it | Daredevil (laughs mid-air, lands with a pose) |
| poke it | Ticklish (giggles, wriggles before you touch) |
| hold or slowly squeeze it | Cuddly (leans toward your finger) |
| feed it liked foods | Foodie (dances when the tray opens) |
| leave it alone | Independent (explores, plays by itself) |
| tilt or shake the phone | Thrill-seeker (rolls toward the tilt on purpose) |

Up to three traits per blob. Traits change idle behaviour and affect compatibility.

---

## 6. The second blob (from day 4)

On the morning of **day 4**, a special gift box (foil wrap, sparkle bow) drops in. Same three-tap
unwrap as today, revealing a species you don't already have. From then on both blobs have their own
meals and sleep schedules. The collapsed card bar shows both; tap a blob to switch the card to it.

---

## 7. Compatibility (hearts)

A **friendship meter** of 0–5 hearts appears when two blobs live together. Tap it to open:

```
┌──────────────────────────────────────┐
│  Wibble 💗 Boing        ♥♥♡♡♡  42%   │
│  ─────────────────────────────────── │
│  😊 They like:  both love berries     │
│                 bouncing together     │
│  😤 Bugs them:  Boing wakes Wibble    │
│                 up early              │
│  💡 Try:        feed them together    │
└──────────────────────────────────────┘
```

**Base match:** each species has vibe tags (energy: calm/bouncy, social: shy/outgoing,
schedule: early/regular/owl). Matching or complementary tags give a speed multiplier of
**×0.75 to ×1.25**. Every pair can reach five hearts; some just take longer. Shared liked foods and
matching traits add a bonus.

**Earning friendship (100 points per heart, max +120 a day):**

| Event | Points |
| --- | --- |
| Both awake on screen together | +1/min (max 30 a day) |
| Gentle boop (soft bump) | +5 (max 25 a day) |
| Fed in the same window, both liked foods | +10 |
| Both tucked in on time | +10 |
| Snuggling while asleep (put them close) | +10 |
| Flinging one hard into the other | −10 (they glare at you) |
| Either blob gets a strike | −15 |

At ~100 points a day, five hearts takes about **5 days** at the fastest.

**Interactions** happen on their own when blobs are near: boops, squish-hugs (they press together
and dent), bouncing off each other, chasing, copying each other's quirks, sleeping snuggled.
Low-heart pairs sometimes turn away or grumble.

---

## 8. The third blob (the best friend)

At **5 hearts** the pair have a friendship moment: they squish together, sparkles swirl, and a
glowing bubble pops out between them. Tap it 3× to hatch the **Bestie**:

- smaller (about two thirds the size)
- a colour blend of both friends, with a pattern from one of them
- **inherits one trick from each** (e.g. Boing's super hop and Wibble's ripples)
- its own schedule (picked from the two friends') and the same care rules
- does not produce any more blobs: **three is the maximum**

---

## 9. Saving the trio as a card

Once the trio has spent **one full day together**, a **🃏 Make a card** button appears. Saving
plays a short sequence: the three squish together for a photo, a flash, and the card slides onto
the shelf. The run then ends and three new eggs appear.

```
┌────────────────────────┐
│ ✦ WIBBLE · BOING · BB ✦│   ← foil shine if the run had no strikes
│ ┌────────────────────┐ │
│ │   (3D portrait of  │ │
│ │    the trio)       │ │
│ └────────────────────┘ │
│ ♥♥♥♥♥  raised 11 days  │
│ Wibble  Ticklish·Foodie│
│ Boing   Daredevil      │
│ Bubbles Cuddly         │
│ 23 Mar 2027            │
└────────────────────────┘
```

Each card stores the blobs' species, names, pronouns, colours, growth, quirks, traits, hearts and a
snapshot portrait.

---

## 10. Shelf and playground

**🃏 Shelf** (always reachable from the top bar) shows saved cards in a grid. Tap a card to flip it
to its stats. Tap **Play** to open the **playground**:

- the card lies on the floor; **drag each blob off the card** to bring it into the scene
  (1, 2 or all 3), with every quirk, trait and growth step intact
- **no needs**: no meals, sleep or strikes; time of day doesn't matter
- they interact with each other just like in a live run
- drag a blob back onto the card to put it away
- your live family is untouched and waiting when you leave

Later idea (not in this version): mix blobs from different cards in the playground.

---

## 11. Pace

| Real day | What happens |
| --- | --- |
| Day 1 | Pick an egg, hatch, learn its likes. First meals and bedtime. |
| Days 2–3 | Morning growth moments, traits appear. |
| Day 4 | Gift box, second blob, hearts start. |
| Days 4–9 | Hearts build (~5 days at best). Interactions grow richer. |
| ~Day 9 | Five hearts, Bestie hatches. |
| ~Day 10 | Trio card ready. Save, then start a new run. |

A perfect run takes about 10 days, played in short check-ins (about 4 a day).

---

## 12. Fast mode (testing)

Tap the 🥚 on the title screen **5 times** (or open the page with `?debug`) to open a hidden test panel:

- **Speed:** ×1 / ×60 (1 day = 24 min) / ×144 (1 day = 10 min)
- **Jump to:** next meal, bedtime, next morning
- **Cheats:** +1 strike, heal strikes, + great day (brings the next toy present), all toys, grow one step, skip to day 4, +1 heart, Bestie now, card ready
- **Reset save**

Hidden from normal players, and settings are saved separately from the game.

---

## 13. How it will be built

| Module | Job |
| --- | --- |
| `js/clock.js` | game time (real or fast), time-of-day phase, window maths |
| `js/save.js` | versioned save in `localStorage` (this phone only), migrations, export/import code later |
| `js/care.js` | meals, sleep, strikes, healing, catch-up after time away. **Pure logic, unit-tested** |
| `js/growth.js` | daily growth rolls, trait counters, quirks |
| `js/friends.js` | compatibility, points, daily caps, Bestie creation |
| `js/egg.js` | three-tap cracking egg (like the box) |
| `js/sky.js` | dawn/day/dusk/night lighting and stars |
| `js/ui/` | blob card, food tray, friendship panel, card maker, shelf, debug panel |
| existing `blob.js` | gets sleep pose, chewing, yawns, quirks, growth parameters |

**Tests:** fast Node unit tests for `care`/`growth`/`friends` with a fake clock (missed windows,
healing, time away, day rollover at midnight, night-owl bedtimes past midnight, daylight-saving
changes), plus the browser test playing a full run in fast mode: hatch, feed, sleep, gift, hearts,
Bestie, card, playground.

**Build order** (each stage playable and deployed):
1. ✅ Eggs, one blob, clock and sky, meals, sleep, strikes, poof, the blob card, fast mode.
2. **2a ✅ The ranch:** a cozy farm home, a bed per blob, toys you unlock with good care, a reset
   button. **2b ✅** growth and traits; second blob; compatibility; Bestie.
3. ✅ Cards, shelf, playground.

---

## 13b. The ranch (stage 2a)

The blobs live on a cozy little farm ranch so the screen feels like a real place:

- **Pasture:** green grass with flowers, a wooden fence around the play area, a red barn with a
  hayloft, stacked hay bales, a water trough, an apple tree, rolling hills and drifting clouds.
  The sky still follows the phone clock (pink dawn, blue day, orange dusk, starry-blue night with a
  lamp glow and fireflies).
- **Beds:** each blob has its own round pet bed (in its colours) at the back of the pasture.
  Drag the blob and let go over its bed, or tap 🌙 Sleep and it hops in. It sleeps under a quilt in
  its colours, and hops out in the morning. If it isn't sleepy yet, it hops back out.
- **Toys** (the toy bar, bottom left). New toys arrive in a present after great days of care
  (every meal and bedtime met; "great days" are counted per blob). Unlocked toys are kept for good,
  even after starting over.

| Toy | Unlocks after | What it does |
| --- | --- | --- |
| 🪵 Stick | from the start | Drops into the pasture. Drag it to poke the blob; fling it (or carry it somewhere) and the blob runs to fetch it |
| 🔴 Bouncy balls | 1 great day | Tap anywhere to toss a ball; they bounce off the blob |
| ❄️ Freeze ray | 2 great days | Tap the blob to freeze it in a block of ice; tap the ice 3× to crack it (or it thaws in 6 s, shivering) |
| 🪶 Tickle feather | 3 great days | Rub it on the blob for giggles |

  Ideas for later unlocks: bubble wand, squeaky duck in the trough, a trampoline, a little hat rack.
- **Reset (🔄, top right):** asks first ("Start over? … This can't be undone. Your unlocked toys
  stay."), then the blob floats off and you go back to the start screen to pick a new egg.

---

## 13c. Growing up and friends (stage 2b, as built)

- **Growth:** each morning after a day with every checkpoint met, or all but one, the blob takes
  one growth step, in the order bigger, quirk, bouncier, bigger, wobblier, quirk, … The caps are
  +25% size (5 steps of 5%), +0.15 bounce (4 steps), 3 wobble steps (12% less damping each) and 4
  quirks: 13 steps until it is "all grown up". You get a "Day N!" toast with sparkles, and the card
  lists the growth so far.
- **Quirks** play now and then while the blob is awake and idle: 🌀 happy spin, 😛 blep, 🤭 giggle
  fits, 💃 wiggle dance, 🤧 sneeze puffs, 😮 hiccups, 🫧 snore bubbles (while asleep), 🙈 peek-a-boo.
- **Traits** are counted per blob from how you play, checked each morning from day 2, up to three:

| Trait | Counted from | Needs | Shows as |
| --- | --- | --- | --- |
| 🚀 Daredevil | hard flings | 12 | big hops, 🤩 after a fling |
| 🤭 Ticklish | taps | 40 | extra giggles when poked |
| 🤗 Cuddly | holds over 1.2 s | 15 | 💕 when held, hugs its friend |
| 🍰 Foodie | favourite foods eaten | 5 | dreams of cake |
| 🧭 Independent | minutes awake and untouched (half of time away counts) | 240 | wanders off exploring |
| 🎢 Thrill-seeker | phone shakes | 10 | cheers 🎉 when shaken |

- **The second blob:** on day 4, when you have one blob, a shiny gold foil present with sparkles
  drops in. Three taps hatch a surprise species you don't already have. It has its own meals,
  bedtime, bed, card and day count. The card shows a chip for each blob (tap a chip or the blob
  itself to switch), with a ! when one needs something.
- **Hearts:** as in section 7 (100 points per heart, at most 120 a day, ×0.75–×1.25 for how well
  they match). Matching uses vibe tags per species (e.g. calm, loud, shy, silly, bouncy), with
  clashes such as calm and loud, plus the same sleep schedule, shared favourite foods and traits
  that go together. Points: awake together +1/min (30 a day), a gentle bump +5 (25 a day), both
  fed a favourite at the same meal +10, both tucked in on time the same night +10, asleep at the
  same time +10, a hard fling of one into the other −10, any strike −15. Five days of good care
  gets you to five hearts. Each friend's card has a friendship panel: hearts, points to the next
  heart, the match, what they like, what bugs them, and tips.
- **Playing together:** friends boop each other, chase (from 1 heart) and squish-hug (from 2
  hearts) on their own. From 3 hearts their beds move side by side and 💞 floats up while they
  sleep.
- **The Bestie:** at five hearts the two hop together, confetti, and a glowing bubble floats out.
  Three taps pop it and the Bestie hatches: two-thirds size, colours blended from both, the body and
  main trick of one friend and the poke trick of the other, a schedule taken from one of them and a
  favourite food from each, and a name blended from theirs. Same care rules; three blobs is a full
  ranch. If one blob poofs, only that blob leaves (this answers open question 1).

---

## 13d. Cards, shelf and playground (stage 3, as built)

- **Card ready:** once the trio (two friends and their Bestie) has been together for 24 hours of
  game time, a glowing **🃏 Card!** button joins Feed and Sleep. It asks first ("This ends the
  run"), then the three squish together in front of the barn, a camera flash, and the photo (a real
  3D snapshot from a close camera, 4:3) goes on the card. The blobs sparkle away, the shelf opens
  with the new card sliding in, and closing it brings three new eggs.
- **Trios only** (open question 2). **Foil** (rainbow shine and ✦ around the title) if the run
  never had a strike. The card shows the names, the photo, the hearts, the days raised, each blob's
  traits (or quirks) and the date. It stores species, names, pronouns, colours, growth, quirks,
  traits, the Bestie recipe, hearts and the photo.
- **🃏 Shelf:** a top-bar button while raising or picking an egg, and "My cards" on the title
  screen. Cards stand on wooden planks; tap one to flip it to its stats, with **▶ Play**, **💾
  Image** (a PNG through the phone's share sheet, or a download) and 🗑 (asks first). Cards are
  kept on this phone in their own storage, separate from the run, and survive starting over.
- **Playground (on the ranch):** the live family is tidied away (time keeps going for them, and
  they come back with the usual "while you were away" summary). The card lies on the grass; drag a
  blob off it to bring it out (one, two or all three), with growth, quirks and traits intact. No
  meals, sleep or strikes; they play together (boops, chases, hugs) and the toys work. Drop a blob
  back on the card to put it away. 🏠 Back returns to whatever you were doing.
- **Bestie colours** now blend round the colour wheel (pink + teal makes violet rather than grey).

## 13e. The house, the wheel and word bubbles (stage 4, as built)

- **Two places:** the farm and the blobs' house (a cottage just behind the back fence). You look
  at one at a time, through the same camera: tap the cottage or the 🏡 House button to go in, the
  door or 🌾 Farm to go out. Each blob is in one place (saved as `pet.place`). The house is mostly
  empty for now (things to put in it come later): wooden floor, wallpaper, windows that show the
  sky outside, a rug, the **beds** (moved in from the farm), a **couch** and a **TV**.
- **On their own:** sleepy and asleep blobs walk to the gate and go in to bed; awake blobs indoors
  wander back out after a while; a bored blob (untouched for a while) sits on the couch and watches
  TV (the TV comes on, its eyes follow the show) for half a minute or so; a happy blob with energy
  runs on the **hamster wheel** on the farm for 7 to 12 seconds (the wheel spins with it, a bit
  of mood). Blobs elsewhere move on a slower timer and come in through the door if you are
  watching. Drag a blob through the gate or door to carry it (you go with it), or into the wheel.
  Choosing a blob's chip, or feeding it, takes you to where it is. The card photo and the
  friendship bubble gather everyone first.
- **Word bubbles:** `js/speech.js` picks a line by mood and age: baby talk on days 1–2, first
  words from day 3, sentences from day 6, plus lines from traits and lines to friends (with their
  name). Never the same line twice in a row, at most one every 7 seconds per blob. Moods: hungry,
  sleepy, sad, grumpy, happy, bored, liked/disliked food, fling, poke, wheel, TV, going in or out,
  good night, good morning, friend and reply. The card sheet shows the talking stage and how many
  things the blob can say.
- **Installable app:** a web app manifest and icon, and a service worker that saves every file of
  a release so the game opens offline. Updates download in the background and switch on at the
  next launch (a toast says when one is ready).

---

## 14. Open questions

1. ~~**When one blob poofs** in a family of two or three, should only that blob leave?~~ Built
   that way: only that blob leaves; the run ends when the last one does.
2. ~~**Duo cards?**~~ Decided: cards are for trios only.
3. **Naming:** prompt for a name at hatch time, or keep the species name until the player taps ✏️?
4. **Daily check-ins:** are about four a day (three meals and bedtime) the right demand, or should
   lunch be optional?
