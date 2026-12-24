# Content system

How Bible Wake content is planned, written, checked, reviewed and published (D-041).
Status: **passage list approved 2026-12-24 (D-044). The launch content is written and waits for review in [review/](review/README.md).**

## 1. What the app needs

| Content | Used by | In the app today | Launch target |
|---|---|---|---|
| **Passages** (1 to 3 verses each, grouped into branches) | Memorize, alarms, reviews, weekly goal | 6 | 35 to 40 |
| **Confessions** (first person, one per passage) | Confess | 6 | 45, across 5 themes |
| **Bible discoveries** (short sourced facts) | Surprise discoveries | 0 | 12 |
| **Full Bible text** (World English Bible) | Search, Add Scripture | 8 verses | Whole Bible |

Whole chapters and stories are not needed for launch. Someone learning 3 verses a week has about 12 weeks of passages at this target, and 7 a week has about 5. The whole Bible is there for anyone who wants to add their own.

## 2. What makes up one passage

| Part | Who writes it | Example, John 3:16 |
|---|---|---|
| Reference | Agent proposes, founder approves | John 3:16 |
| Verse text | **Copied by script from the WEB source file. Never typed or generated** | |
| Phrases to learn | Agent | 4 short phrases |
| Hard words | Agent | "only born": His one and only |
| Context, 1 or 2 sentences | Agent | Jesus speaking to Nicodemus at night |
| Confession | Agent drafts, founder approves | "God loves me. He gave His Son for me." |
| Other known wordings | Agent | "only begotten Son" counts as a near miss |
| Difficulty, 1 to 5 | Agent | 2 |

Lesson exercises (missing word, put in order, recall) are made by the app from the phrases. Nobody writes them.

## 3. The flow

1. **Plan.** Pick a branch and list its references, easy to hard, 6 to 8 passages.
2. **Founder approves the list.** This is the cheapest moment to change anything.
3. **Draft.** An agent writes one file for the unit with everything in section 2 except verse text.
4. **Build.** The script pulls the verse text from the WEB source and produces the database file.
5. **Check, by machine.** Every phrase must match the verse word for word, every hard word must appear in it, and every reference must exist.
6. **Check, by a second agent** that did not write it, using section 4.
7. **Founder review.** One page per unit: verse, context, confession. Mark each one approve, change or drop.
8. **Publish.** Published content is never edited in place. A change makes a new version, and people's progress is kept.

How to run it: author `artifacts/mobile/supabase/seed/units/<pathway>.<unit>.json` (no verse text, only a reference and how many words go in each phrase), then run `build-units.mjs` for the app file and the review page, and `build-content-seed.mjs --only <files>` for the migration. `lib/learn/contentUnits.test.mjs` holds the machine checks, including that a perfect recital of every verse scores 100%. Still to build: storage for discoveries (Wave 4).

## 4. Rules for writing

**Passages**
- Stand alone without misleading. If the verse was spoken to someone specific, the context says so.
- Between 6 and 50 words.

**Confessions**
- First person, 1 to 3 short sentences, about 15 to 40 words, easy to say aloud.
- Say only what the passage says. Never promise health, money or outcomes.
- Always labelled as a paraphrase, never shown as Scripture.

**Discoveries**
- One surprising, checkable fact in 60 words or fewer, with a related passage.
- Two reliable sources, one of them the Bible text or a reference work. If scholars disagree, say so or drop it.
- No claims of archaeological proof, hidden codes or predictions.

**Everywhere:** warm and plain, never guilt. No denominational debates.

## 5. Proposed launch passages

Approved 2026-12-24. Each branch is one or two units. The first six Foundations passages are already in the app as a draft.

| Branch | Passages |
|---|---|
| **Foundations** | John 3:16 · 1 John 4:19 · Romans 5:8 · Jeremiah 31:3 · Lamentations 3:22–23 · Romans 8:38–39 · Genesis 1:1 · Psalm 119:105 · Ephesians 2:8–9 · John 14:6 |
| **Identity in Christ** | John 1:12 · Romans 8:1 · 2 Corinthians 5:17 · Galatians 3:26 · Galatians 2:20 · Ephesians 2:10 · 1 Peter 2:9 |
| **Peace & trust** | Psalm 46:1 · 1 Peter 5:7 · Isaiah 26:3 · Matthew 11:28 · John 14:27 · Proverbs 3:5–6 · Philippians 4:6–7 |
| **Faith & courage** | Philippians 4:13 · 2 Timothy 1:7 · Psalm 27:1 · Hebrews 11:1 · Joshua 1:9 · Isaiah 41:10 · Deuteronomy 31:6 |
| **Prayer & hope** | Matthew 7:7 · 1 Thessalonians 5:16–18 · Romans 15:13 · Hebrews 4:16 · Psalm 34:18 · Isaiah 40:31 · Jeremiah 29:11 |

That is 38 passages. Notes for review:
- **Jeremiah 29:11** and **Joshua 1:9** were spoken to particular people. Their context has to say so.
- **Philippians 4:13** is about contentment in hardship, not winning. The confession must reflect that.

**Confession themes:** the four branches after Foundations, plus **Gratitude**, which needs its own seven: Psalm 107:1 · Psalm 100:4 · James 1:17 · Psalm 103:2 · Colossians 3:17 · Psalm 118:24 · 2 Corinthians 9:15.

**Discovery ideas, all unverified until sourced:** the alphabet pattern in Psalm 119 · the alphabet poems in Lamentations · God's name in the Book of Esther · why Romans ends with so many greetings · who carried Paul's letters · what "selah" may mean.

## 6. After launch

A steady pace is one new branch and four discoveries a month. Choose the next branch from what people search for and finish, without looking at anyone's private answers.

## 7. What the founder does

- Approve or edit the list in section 5.
- Review each unit once, about 10 minutes for 7 passages.
- Ideally, ask one trusted pastor or teacher to read the confessions and context notes before launch.
