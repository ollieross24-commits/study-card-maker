import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../cards.js';

let n = 0;
const id = () => `id-${++n}`;
const today = '2026-03-10';
const full = { topic: 'T', example: 'E', steps: 'one\n\ntwo', question: 'Q', answer: 'A' };

test('sample notes: topics, definitions, sections, shared nothing lost', () => {
  const { drafts, unused } = c.parseNotes(c.SAMPLE_NOTES);
  assert.deepEqual(unused, []);
  assert.deepEqual(drafts.map((d) => d.topic), ['Fractions', 'Area', 'Area']);
  assert.equal(drafts[0].question, 'What does “Numerator” mean?');
  assert.match(drafts[0].example, /^In 3\/5/);
  assert.equal(drafts[1].steps.length, 3);
  assert.equal(drafts[1].steps[0], 'Area of a rectangle is length times width.');
  assert.equal(drafts[1].answer, '6 square metres.');
  assert.deepEqual(c.missing(drafts[2]), ['a worked example']);
});

test('lines no rule uses are listed with their number', () => {
  const { drafts, unused } = c.parseNotes('just a sentence\nMeet at 10:30\nhttps://example.org\nExample:\n\nA: b\nAnswer: other');
  assert.equal(drafts.length, 1);
  assert.deepEqual(unused.map((u) => u.number), [1, 2, 3, 4, 7]);
});

test('a question after a definition makes a second card with the same example', () => {
  const { drafts } = c.parseNotes('Sum: result of adding\nExample: 1 + 1 = 2\nQuestion: 2 + 2?\nAnswer: 4\nAnswer is not repeated');
  assert.equal(drafts.length, 2);
  assert.equal(drafts[0].answer, 'result of adding');
  assert.equal(drafts[1].example, '1 + 1 = 2');
  assert.equal(drafts[1].answer, '4\nAnswer is not repeated');
});

test('second example starts a new card; a heading stops attaching', () => {
  const { drafts } = c.parseNotes('Example: one\nExample: two\n# New\nQuestion: q');
  assert.deepEqual(drafts.map((d) => [d.topic, d.example, d.question]), [['', 'one', ''], ['', 'two', ''], ['New', '', 'q']]);
});

test('over-long input is refused or listed, never cut', () => {
  assert.throws(() => c.parseNotes('x'.repeat(c.MAX_NOTES + 1)), /too long/);
  const long = 'y'.repeat(c.MAX_TEXT);
  const { drafts, unused } = c.parseNotes(`Example: ${long}\nmore`);
  assert.equal(drafts[0].example, long);
  assert.equal(unused[0].text, 'more');
});

test('drafts are not studied, repeats are skipped, approval needs every part', () => {
  const s = c.emptyState();
  const { drafts } = c.parseNotes(c.SAMPLE_NOTES);
  assert.deepEqual(c.addDrafts(s, drafts, today, id), { added: 3, repeats: 0 });
  assert.deepEqual(c.addDrafts(s, drafts, today, id), { added: 0, repeats: 3 });
  assert.equal(c.dueCards(s, today).length, 0);
  assert.throws(() => c.saveCard(s, { ...full, example: ' ' }, true, today, id), /worked example/);
  assert.equal(s.cards.length, 3);
  const card = c.saveCard(s, full, true, today, id, s.cards[0].id);
  assert.deepEqual(card.steps, ['one', 'two']);
  assert.equal(c.dueCards(s, today).length, 1);
});

test('Leitner: got it moves up and waits longer, again goes back to box 1 today', () => {
  const s = c.emptyState();
  const { id: cid } = c.saveCard(s, full, true, today, id);
  assert.deepEqual([1, 2, 3, 4, 5].map(() => c.rate(s, cid, true, today).due),
    ['2026-03-12', '2026-03-14', '2026-03-18', '2026-03-26', '2026-03-26']);
  const card = c.rate(s, cid, false, today);
  assert.deepEqual([card.box, card.due], [1, today]);
});

test('delete and undo', () => {
  const s = c.emptyState();
  const { id: cid } = c.saveCard(s, full, false, today, id);
  const gone = c.removeCard(s, cid);
  c.restoreCard(s, gone);
  assert.equal(s.cards[0].id, cid);
  assert.throws(() => c.restoreCard(s, gone), /already/);
});

test('saved data is checked', () => {
  const s = c.emptyState();
  c.saveCard(s, full, true, today, id);
  assert.deepEqual(c.parseData(JSON.stringify(s)), s);
  const broken = (change) => {
    const copy = structuredClone(s);
    change(copy.cards[0], copy);
    assert.throws(() => c.parseData(JSON.stringify(copy)));
  };
  broken((card) => { card.example = ''; });
  broken((card) => { card.box = 9; });
  broken((card) => { card.due = '2026-02-30'; });
  broken((card) => { card.extra = 1; });
  broken((card, state) => { state.cards.push({ ...card }); });
  assert.throws(() => c.parseData('nope'), /JSON/);
});
