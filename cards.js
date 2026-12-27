// Pure logic. No DOM, no storage. "today" is always passed in.
export const VERSION = 1;
export const MAX_CARDS = 2000;
export const MAX_NOTES = 50_000;
export const MAX_TEXT = 5000; // example, question, answer, one step
export const MAX_TOPIC = 80;
export const MAX_STEPS = 30;
export const MAX_BYTES = 10_000_000;
// Leitner boxes: days until a card in that box comes back after "Got it".
export const DAYS = { 2: 2, 3: 4, 4: 8, 5: 16 };

export const emptyState = () => ({ version: VERSION, cards: [] });

const must = (ok, message = 'That card is no longer there. It may have been removed in another tab.') => {
  if (!ok) throw new Error(message);
  return ok;
};

// ---- dates ----
const pad = (n) => String(n).padStart(2, '0');
export const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (date, n) => new Date(Date.parse(`${date}T00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const isDate = (s) => typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s) && addDays(s, 0) === s;

// ---- notes to drafts ----
const blank = (topic) => ({ topic, example: '', steps: [], question: '', answer: '' });
const HEADING = /^#{1,6}\s+(.+)$/;
const SECTION = /^(example|steps|question|answer)\s*:\s*(.*)$/i;
const DEFINITION = /^(.{1,60}?)(?::\s+|\s+[-–—]\s+)(.+)$/;
const BULLET = /^(?:[-*•]|\d{1,2}[.)])\s+/;

// Fixed rules, no guessing. Every non-empty line ends up in a draft, a topic, or `unused`.
export function parseNotes(text) {
  if (text.length > MAX_NOTES) throw new Error(`The notes are too long. Use ${MAX_NOTES.toLocaleString('en')} characters or fewer at a time.`);
  const drafts = [];
  const unused = [];
  let topic = '';
  let card = null; // the draft that later sections attach to
  let part = null; // the open section: example, steps, question or answer
  let header = null; // a section line with nothing after it yet
  const fromDefinition = new WeakSet();
  const skip = (number, line) => unused.push({ number, text: line });
  const newCard = (values) => {
    card = { ...blank(topic), ...values };
    drafts.push(card);
  };
  const add = (value, number, line) => {
    if (part === 'steps') {
      const step = value.replace(BULLET, '');
      if (card.steps.length >= MAX_STEPS || step.length > MAX_TEXT || !step) return skip(number, line);
      card.steps.push(step);
    } else {
      const next = card[part] ? `${card[part]}\n${value}` : value;
      if (next.length > MAX_TEXT) return skip(number, line);
      card[part] = next;
    }
    header = null;
  };
  const close = () => {
    if (header) skip(header.number, header.line);
    header = null;
    part = null;
  };

  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    const number = index + 1;
    const line = raw.trim();
    if (!line) return close();
    const heading = HEADING.exec(line);
    if (heading) {
      close();
      card = null;
      topic = heading[1].trim();
      if (topic.length > MAX_TOPIC) {
        topic = '';
        skip(number, line);
      }
      return;
    }
    const section = SECTION.exec(line);
    if (section) {
      close();
      const name = section[1].toLowerCase();
      if (name === 'question' && card?.question) {
        // A written question after "Term: meaning" is a second card that shares the example.
        newCard(fromDefinition.has(card) ? { example: card.example, steps: [...card.steps] } : {});
      } else if ((name === 'example' && card?.example) || (name === 'steps' && card?.steps.length)) newCard();
      else if (!card) newCard();
      else if (name === 'answer' && card.answer) return skip(number, line); // never overwrite an answer
      part = name;
      header = { number, line };
      if (section[2]) add(section[2], number, line);
      return;
    }
    if (part) return add(line, number, line);
    const definition = DEFINITION.exec(line.replace(BULLET, ''));
    if (definition && /\p{L}/u.test(definition[1]) && definition[1].split(/\s+/).length <= 8 && definition[2].length <= MAX_TEXT) {
      const term = definition[1].trim();
      newCard({ question: `What does “${term}” mean?`, answer: definition[2].trim() });
      fromDefinition.add(card);
      return;
    }
    skip(number, line);
  });
  close();
  // A section header with nothing usable leaves an empty draft behind.
  return { drafts: drafts.filter((d) => d.example || d.steps.length || d.question || d.answer), unused };
}

// ---- cards ----
export function missing(card) {
  return [['example', 'a worked example'], ['question', 'a practice question'], ['answer', 'an answer']]
    .filter(([key]) => !card[key].trim()).map(([, name]) => name);
}

const contentKey = (c) => JSON.stringify([c.topic, c.example, c.steps, c.question, c.answer]);

// Adds parsed drafts, skipping ones already there.
export function addDrafts(state, drafts, today, newId) {
  const seen = new Set(state.cards.map(contentKey));
  let added = 0;
  for (const draft of drafts) {
    if (seen.has(contentKey(draft))) continue;
    must(state.cards.length < MAX_CARDS, `There is room for ${MAX_CARDS} cards. Delete some first. Nothing was added.`);
    seen.add(contentKey(draft));
    state.cards.push({ id: newId(), ...draft, ready: false, box: 1, due: today });
    added += 1;
  }
  return { added, repeats: drafts.length - added };
}

// Adds a card, or changes one when `id` is given. `ready` approves it for study.
export function saveCard(state, input, ready, today, newId, id = null) {
  const value = {
    topic: input.topic.trim(),
    example: input.example.trim(),
    steps: input.steps.split('\n').map((s) => s.trim()).filter(Boolean),
    question: input.question.trim(),
    answer: input.answer.trim(),
  };
  const errors = [];
  const check = (field, bad, message) => bad && errors.push({ field, message });
  check('topic', value.topic.length > MAX_TOPIC, `Use ${MAX_TOPIC} characters or fewer.`);
  for (const key of ['example', 'question', 'answer']) check(key, value[key].length > MAX_TEXT, `Use ${MAX_TEXT} characters or fewer.`);
  check('steps', value.steps.length > MAX_STEPS || value.steps.some((s) => s.length > MAX_TEXT), `Use ${MAX_STEPS} steps or fewer.`);
  if (ready) {
    check('example', !value.example, 'Write a worked example first. The app does not make one up.');
    check('question', !value.question, 'Write a practice question.');
    check('answer', !value.answer, 'Write the answer.');
  } else check('question', !value.example && !value.question && !value.answer && !value.steps.length, 'Fill in at least one box.');
  if (errors.length) throw Object.assign(new Error(errors[0].message), { field: errors[0].field, errors });
  if (id) return Object.assign(must(state.cards.find((c) => c.id === id)), value, { ready });
  must(state.cards.length < MAX_CARDS, `There is room for ${MAX_CARDS} cards. Delete some first.`);
  const card = { id: newId(), ...value, ready, box: 1, due: today };
  state.cards.push(card);
  return card;
}

export function removeCard(state, id) {
  const index = state.cards.findIndex((c) => c.id === id);
  must(index >= 0);
  return { index, record: state.cards.splice(index, 1)[0] };
}
export function restoreCard(state, { index, record }) {
  must(!state.cards.some((c) => c.id === record.id), 'Cannot undo: that card is already there.');
  must(state.cards.length < MAX_CARDS, 'Cannot undo: there is no room.');
  state.cards.splice(index, 0, record);
}

// ---- study ----
// Ready cards due today, lowest box first (those missed or new), then longest waiting.
export const dueCards = (state, today) => state.cards
  .filter((c) => c.ready && c.due <= today)
  .sort((a, b) => a.box - b.box || a.due.localeCompare(b.due));

export function rate(state, id, got, today) {
  const card = must(state.cards.find((c) => c.id === id && c.ready));
  card.box = got ? Math.min(5, card.box + 1) : 1;
  card.due = got ? addDays(today, DAYS[card.box]) : today;
  return card;
}

// ---- saved data and backups ----
// Throws with a plain message unless the text is a complete, correct record.
export function parseData(text) {
  const bad = (why) => { throw new Error(why); };
  if (new TextEncoder().encode(text).length > MAX_BYTES) bad('The file is too big.');
  let data;
  try { data = JSON.parse(text); } catch { bad('The file is not readable JSON.'); }
  const only = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => keys.includes(k));
  const str = (s, max) => typeof s === 'string' && s.length <= max;

  if (!only(data, ['version', 'cards']) || !Array.isArray(data.cards)) bad('This is not a study cards backup.');
  if (data.version !== VERSION) bad('This file is from a different version of the app.');
  if (data.cards.length > MAX_CARDS) bad('The file has too many cards.');
  const ids = new Set();
  for (const c of data.cards) {
    const ok = only(c, ['id', 'topic', 'example', 'steps', 'question', 'answer', 'ready', 'box', 'due'])
      && typeof c.id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(c.id) && !ids.has(c.id)
      && str(c.topic, MAX_TOPIC) && ['example', 'question', 'answer'].every((k) => str(c[k], MAX_TEXT))
      && Array.isArray(c.steps) && c.steps.length <= MAX_STEPS && c.steps.every((s) => str(s, MAX_TEXT))
      && typeof c.ready === 'boolean' && (!c.ready || !missing(c).length)
      && [1, 2, 3, 4, 5].includes(c.box) && isDate(c.due);
    if (!ok) bad('One of the cards is not right.');
    ids.add(c.id);
  }
  return data;
}

// Written for this project.
export const SAMPLE_NOTES = `# Fractions

Numerator: the top number of a fraction. It counts the parts you have.
Example: In 3/5, a bar is cut into 5 equal parts and 3 are shaded. The numerator is 3.

# Area

Example: A rug is 4 m long and 2 m wide. Find the floor it covers.
Steps:
1. Area of a rectangle is length times width.
2. 4 × 2 = 8.
3. The rug covers 8 square metres.
Question: A table top is 3 m long and 2 m wide. What is its area?
Answer: 6 square metres.

Perimeter - the distance all the way round a shape.
`;
