# Study card maker

Turn your own notes into study cards. Each card shows a **worked example first**, then the
practice question, then the answer.

It uses no AI and no API key. It has no accounts and no tracking, and your notes are never sent
to a server. Cards stay in the browser on your device.

| Notes | Review a draft | Cards | Study |
| --- | --- | --- | --- |
| ![Paste notes screen](docs/notes.png) | ![Review a draft card screen](docs/review.png) | ![Card list screen](docs/cards.png) | ![Study screen](docs/study.png) |

The notes in these pictures were written for this project.

## Using it

1. **Notes.** Paste or type your notes and press *Make draft cards*.
2. **Cards.** Review each draft, fix it and press *Approve and save*. A card needs a worked
   example, a question and an answer. If your notes have no example, the app asks you to write
   one. It never makes one up.
3. **Study.** Read the example, then show the question, try it, and show the answer. Choose
   *Got it* or *Again*.
4. **Print ready cards** prints each example and question, with the answers on a separate page.
5. **Backup.** Press *Save backup file* often and keep the file somewhere safe.
   *Restore from backup* replaces what is on the device, after you confirm.

### How to write notes

```text
# Topic name

Term: what it means

Example: a worked example
Steps:
1. first step
2. second step
Question: a practice question
Answer: the answer
```

- A line starting with `#` sets the topic.
- `Term: what it means` or `Term - what it means` makes a definition card. The term can be up
  to 8 words and 60 characters.
- `Example:`, `Steps:`, `Question:` and `Answer:` sections run until a blank line, a heading or
  the next of these words. Leave a blank line before the next term.
- A `Question:` after a definition makes a second card that uses the same example.
- Lines that fit no rule are listed with their line numbers, so nothing disappears silently.

### How cards come back

There are five boxes. A new card is in box 1. *Got it* moves it up one box, and it comes back
after 2, 4, 8 or 16 days. *Again* puts it back in box 1, and it returns the same day.

## Setup

There is no build step. To run it on your own computer (needs
[Node.js](https://nodejs.org) 22 or newer):

```sh
npm start
```

Then open <http://localhost:8080/>.

To host it on GitHub Pages, go to *Settings > Pages*, choose *Deploy from a branch*, then
`main` and `/ (root)`. Open the `https://` address that GitHub shows you. After the first visit
it also works without the internet.

## Privacy

- Cards are stored in your browser only. Nothing is uploaded.
- The app loads files only from its own address. The web host can see ordinary visit logs.
- Backup files and printouts are not encrypted.

## Tests

```sh
npm ci
npx playwright install chromium   # first time only
npm test                          # logic tests
npm run test:e2e                  # browser tests at phone size
npm run screenshots               # remakes docs/*.png
```

## Limitations

- The app follows fixed rules. It does not understand your notes, and it does not check that an
  example or answer is correct.
- Paste text only. It cannot read PDFs, photos or documents.
- The notes box is not saved. Only the cards are. Lines not used are shown until you reload the page.
- Changing your notes and making drafts again can add near-copies of cards you already have.
- You cannot choose a topic to study; all due cards are mixed.
- One device only. There is no sync.
- Clearing the browser's data deletes the cards. Save backups. Safari may delete data for sites
  that are not added to the Home Screen.
- Other web pages served from the same address (for example other GitHub Pages projects of the
  same account) could read the stored cards.
- Not tested on physical phones, with real touch, in Safari or Firefox, with a screen reader, or
  on a paper printer. Browser tests use Chromium's phone emulation.
- The fixed words (`Example:` and the others) and the app are English only.
- Limits: 2,000 cards, 50,000 characters of notes at a time, 5,000 characters per box, 30 steps,
  80 characters per topic.

## License

[MIT](LICENSE). The app ships no third-party code; see [THIRD_PARTY.md](THIRD_PARTY.md) for the
development tools.
