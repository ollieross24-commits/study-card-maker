import * as cards from './cards.js';

const KEY = 'study-card-maker';
const $ = (selector) => document.querySelector(selector);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const attrs = (node, values) => {
  for (const [name, value] of Object.entries(values)) node.setAttribute(name, value);
  return node;
};
const button = (text, label, focus, onclick, className = '') => {
  const b = attrs(el('button', { type: 'button', textContent: text, className, onclick }), { 'aria-label': label });
  b.dataset.focus = focus;
  return b;
};

let state = cards.emptyState();
let damaged = null; // raw text of saved data we could not read; never overwritten by normal actions
let askedToPersist = false;

const today = () => cards.localDate();
const newId = () => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, '0')).join('');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function read() {
  const raw = localStorage.getItem(KEY);
  return raw === null ? cards.emptyState() : cards.parseData(raw);
}

function load() {
  try {
    state = read();
    damaged = null;
  } catch (error) {
    state = cards.emptyState();
    try { damaged = localStorage.getItem(KEY) ?? ''; } catch { damaged = ''; }
    $('#damaged-why').textContent = error.message;
  }
  $('#damaged').hidden = damaged === null;
}

function write(next) {
  const text = JSON.stringify(next);
  cards.parseData(text); // never save something we could not load again
  try {
    localStorage.setItem(KEY, text);
  } catch {
    throw new Error('NOT SAVED. This browser has no room or does not allow saving. Nothing was changed.');
  }
  state = next;
  if (!askedToPersist) {
    askedToPersist = true;
    navigator.storage?.persist?.().catch(() => {});
  }
}

// Every change starts from what is saved right now, so another open tab is never overwritten.
function commit(change) {
  if (damaged !== null) throw new Error('NOT SAVED. The saved data could not be read. See the warning at the top.');
  const next = read();
  const result = change(next);
  write(next);
  return result;
}

// ---- messages ----
let undoAction = null;
function say(message, undo = null, isError = false) {
  $('#status-text').textContent = message;
  $('#status').classList.toggle('error', isError);
  $('#status').classList.toggle('empty', !message);
  undoAction = undo;
  $('#undo').hidden = !undo;
}
function fail(error) {
  load();
  render();
  say(error.message, null, true);
}

$('#undo').onclick = () => {
  if (!undoAction) return;
  try {
    undoAction();
    render();
    say('Undone.');
  } catch (error) {
    fail(error);
  }
  $('.view:not([hidden]) h2').focus();
};

// ---- forms ----
function clearErrors(form) {
  for (const node of form.querySelectorAll('[aria-invalid]')) node.removeAttribute('aria-invalid');
  for (const node of form.querySelectorAll('.field-error')) node.hidden = true;
}
function showErrors(form, errors) {
  clearErrors(form);
  for (const { field, message } of errors) {
    $(`#${field}`).setAttribute('aria-invalid', 'true');
    $(`#${field}-error`).textContent = message;
    $(`#${field}-error`).hidden = false;
  }
  $(`#${errors[0].field}`).focus();
  say('Not saved yet. Please fix the marked box.', null, true);
}
// Runs a change for a form. Returns true if it was saved.
function submit(form, change) {
  try {
    commit(change);
  } catch (error) {
    if (error.field) {
      load();
      render();
      showErrors(form, error.errors ?? [error]);
    } else fail(error);
    return false;
  }
  clearErrors(form);
  return true;
}

// ---- views ----
let current = 'notes';
function show(name) {
  current = name;
  for (const view of document.querySelectorAll('.view')) view.hidden = view.id !== `view-${name}`;
  for (const tab of document.querySelectorAll('nav button')) {
    if (tab.dataset.view === name) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  render();
  $(`#view-${current} h2`).focus();
}
for (const tab of document.querySelectorAll('nav button')) tab.onclick = () => show(tab.dataset.view);

const nameOf = (c) => (c.question || c.example || c.steps[0] || c.answer).split('\n')[0].slice(0, 60);
const block = (label, text) => [el('h4', { textContent: label }), el('p', { className: 'text', textContent: text })];
const exampleParts = (c) => [
  ...block('Worked example', c.example),
  ...(c.steps.length ? [el('ol', {}, ...c.steps.map((s) => el('li', { className: 'text', textContent: s })))] : []),
];

function cardItem(c) {
  const lacks = cards.missing(c);
  const note = c.ready ? `Box ${c.box} of 5` : lacks.length ? `Needs ${lacks.join(' and ')}.` : 'Check it, then approve it.';
  return el('li', { className: `card ${c.ready ? 'done' : 'open'}` },
    el('h3', { textContent: nameOf(c) }),
    el('p', { className: 'hint', textContent: c.topic ? `${c.topic} · ${note}` : note }),
    el('div', { className: 'row' },
      button(c.ready ? 'Edit' : 'Review', `${c.ready ? 'Edit' : 'Review'} card: ${nameOf(c)}`, `edit:${c.id}`, () => openEditor(c.id)),
      button('Delete', `Delete card: ${nameOf(c)}`, `delete:${c.id}`, () => remove(c.id), 'quiet')));
}

let renderedOn = today();
function render() {
  renderedOn = today();
  const active = document.activeElement?.dataset?.focus;
  const ready = state.cards.filter((c) => c.ready);
  const drafts = state.cards.filter((c) => !c.ready);
  $('#card-count').textContent = `${plural(drafts.length, 'draft')} and ${plural(ready.length, 'ready card')}.`;
  $('#draft-list').replaceChildren(...drafts.map(cardItem));
  $('#ready-list').replaceChildren(...ready.map(cardItem));
  $('#print').disabled = !ready.length;
  renderStudy();
  if (active) {
    const target = document.querySelector(`.view:not([hidden]) [data-focus="${CSS.escape(active)}"]`);
    if (target) target.focus();
    else if (document.activeElement === document.body) $('.view:not([hidden]) h2').focus();
  }
}

// ---- notes ----
$('#load-sample').onclick = () => {
  if ($('#notes').value.trim()) return say('The box already has text, so the sample was not added.', null, true);
  $('#notes').value = cards.SAMPLE_NOTES;
  say('Sample notes added. Press “Make draft cards”.');
};
$('#notes-form').onsubmit = (event) => {
  event.preventDefault();
  const form = event.target;
  let parsed;
  try {
    parsed = cards.parseNotes($('#notes').value);
    if (!parsed.drafts.length && !parsed.unused.length) throw new Error('Type or paste some notes first.');
  } catch (error) {
    return showErrors(form, [{ field: 'notes', message: error.message }]);
  }
  let result = { added: 0, repeats: 0 };
  if (parsed.drafts.length && !submit(form, (s) => { result = cards.addDrafts(s, parsed.drafts, today(), newId); })) return;
  clearErrors(form);
  render();
  $('#unused').hidden = !parsed.unused.length;
  $('#unused-list').replaceChildren(...parsed.unused.map((u) => el('li', { className: 'text', textContent: `Line ${u.number}: ${u.text}` })));
  const repeats = result.repeats ? ` ${plural(result.repeats, 'card')} already there.` : '';
  const left = parsed.unused.length ? ` ${plural(parsed.unused.length, 'line')} not used.` : '';
  say(`Made ${plural(result.added, 'draft')}.${repeats}${left} ${result.added ? 'Review them on the Cards page.' : ''}`.trim());
  if (parsed.unused.length) $('#unused-title').focus();
};

// ---- card editor ----
const FIELDS = ['topic', 'example', 'steps', 'question', 'answer'];
const form = $('#card-form');
let editing = null;
function closeEditor() {
  editing = null;
  form.reset();
  clearErrors(form);
  form.hidden = true;
}
function openEditor(id = null) {
  closeEditor();
  const c = state.cards.find((x) => x.id === id);
  editing = c?.id ?? null;
  if (c) for (const f of FIELDS) $(`#${f}`).value = f === 'steps' ? c.steps.join('\n') : c[f];
  $('#form-title').textContent = c ? (c.ready ? 'Edit card' : 'Review draft') : 'New card';
  form.hidden = false;
  say('');
  $(c && cards.missing(c).length ? `#${FIELDS.find((f) => ['example', 'question', 'answer'].includes(f) && !c[f])}` : '#topic').focus();
}
$('#new-card').onclick = () => openEditor();
$('#card-cancel').onclick = () => {
  const id = editing;
  closeEditor();
  say('Cancelled. Nothing was changed.');
  (document.querySelector(`[data-focus="edit:${CSS.escape(id ?? '')}"]`) ?? $('#new-card')).focus();
};
form.onsubmit = (event) => {
  event.preventDefault();
  const ready = event.submitter?.value === 'ready';
  const raw = Object.fromEntries(FIELDS.map((f) => [f, $(`#${f}`).value]));
  if (!submit(form, (s) => cards.saveCard(s, raw, ready, today(), newId, editing))) return;
  closeEditor();
  render();
  say(ready ? 'Card approved. It is ready to study.' : 'Draft saved.');
  $('#view-cards h2').focus();
};

function remove(id) {
  let gone;
  try {
    gone = commit((s) => cards.removeCard(s, id));
  } catch (error) {
    return fail(error);
  }
  if (editing === id) closeEditor();
  render();
  say('Card deleted.', () => commit((s) => cards.restoreCard(s, gone)));
  $('#undo').focus();
}

// ---- study: example, then question, then answer ----
let study = null; // { id, stage }
let missed = []; // cards marked Again wait behind the other due cards
function renderStudy() {
  const queue = cards.dueCards(state, today())
    .sort((a, b) => missed.indexOf(a.id) - missed.indexOf(b.id));
  const c = queue.find((x) => x.id === study?.id) ?? queue[0];
  if (study?.id !== c?.id) study = c ? { id: c.id, stage: 0 } : null;
  const anyReady = state.cards.some((x) => x.ready);
  $('#due-count').textContent = c ? `${plural(queue.length, 'card')} left for today.` : anyReady
    ? 'Nothing left for today. Come back tomorrow.' : 'No ready cards yet. Approve a draft on the Cards page.';
  if (!c) return $('#study-area').replaceChildren();

  const next = (text, stage) => button(text, text, 'next', () => {
    study.stage = stage;
    renderStudy();
    $(`#stage-${stage}`).focus();
  }, 'primary');
  const section = (stage, ...children) => attrs(el('div', { id: `stage-${stage}`, className: 'card', tabIndex: -1 }, ...children), { role: 'group', 'aria-label': ['Step 1 of 3', 'Step 2 of 3', 'Step 3 of 3'][stage] });
  const parts = [section(0, ...(c.topic ? [el('p', { className: 'hint', textContent: c.topic })] : []), ...exampleParts(c))];
  if (study.stage >= 1) parts.push(section(1, ...block('Practice question', c.question)));
  if (study.stage >= 2) parts.push(section(2, ...block('Answer', c.answer)));
  if (study.stage === 0) parts.push(next('Show the practice question', 1));
  if (study.stage === 1) parts.push(next('Show the answer', 2));
  if (study.stage === 2) {
    parts.push(button('Got it', 'Got it', 'got', () => answer(true), 'primary'), button('Again', 'Again', 'again', () => answer(false)));
  }
  $('#study-area').replaceChildren(...parts);
}
function answer(got) {
  const { id } = study;
  let c;
  try {
    c = commit((s) => cards.rate(s, id, got, today()));
  } catch (error) {
    return fail(error);
  }
  missed = missed.filter((x) => x !== id);
  if (!got) missed.push(id);
  study = null;
  render();
  say(got ? `Moved to box ${c.box}. It comes back in ${cards.DAYS[c.box]} days.` : 'Back to box 1. It will come round again today.');
  ($('#stage-0') ?? $('#view-study h2')).focus();
}

// ---- print ----
function renderPrint() {
  const ready = state.cards.filter((c) => c.ready);
  const list = (make) => ready.map((c, i) => el('div', { className: 'card' }, el('h3', { textContent: `${i + 1}. ${c.topic || 'Card'}` }), ...make(c)));
  $('#print-area').replaceChildren(
    el('h2', { textContent: 'Study cards' }),
    ...list((c) => [...exampleParts(c), ...block('Practice question', c.question)]),
    el('div', { id: 'print-answers' }, el('h2', { textContent: 'Answers' }), ...list((c) => block('Answer', c.answer))),
  );
}
$('#print').onclick = () => print();
addEventListener('beforeprint', renderPrint);

// ---- files ----
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
$('#save-backup').onclick = () => {
  if (damaged !== null) return say('No backup made. The saved data could not be read. Press “Download the saved data” at the top instead.', null, true);
  download(`study-cards-backup-${today()}.json`, JSON.stringify(state, null, 2), 'application/json');
  say('Backup file made. Look in your downloads, and keep a copy somewhere safe.');
};
$('#save-backup-damaged').onclick = () => download(`study-cards-damaged-data-${today()}.txt`, damaged, 'text/plain');

let pending = null;
const count = (data) => plural(data.cards.length, 'card');
function closeRestore() {
  pending = null;
  $('#confirm').hidden = true;
  $('#restore').value = '';
}

$('#restore').onchange = async () => {
  const [file] = $('#restore').files;
  if (!file) return;
  pending = null;
  $('#confirm').hidden = true;
  try {
    if (file.size > cards.MAX_BYTES) throw new Error('The file is too big.');
    pending = cards.parseData(await file.text());
  } catch (error) {
    closeRestore();
    say(`That file was not restored. ${error.message} Nothing was changed.`, null, true);
    return;
  }
  say('');
  $('#confirm-text').textContent = `This will replace ${damaged === null ? `what is on this device now (${count(state)})` : 'the saved data that could not be read'} with ${count(pending)} from the file.`;
  $('#confirm').hidden = false;
  $('#confirm-yes').focus();
};
$('#confirm-no').onclick = () => {
  closeRestore();
  say('Restore cancelled. Nothing was changed.');
  $('#restore').focus();
};
function replaced() {
  load();
  closeEditor();
  study = null;
  render();
}
$('#confirm-yes').onclick = () => {
  if (!pending) return;
  let previous;
  try {
    previous = localStorage.getItem(KEY);
    write(pending);
  } catch (error) {
    say(error.message, null, true);
    return;
  }
  const restored = localStorage.getItem(KEY);
  const wasDamaged = damaged !== null;
  closeRestore();
  replaced();
  say('Backup restored.', wasDamaged ? null : () => {
    if (localStorage.getItem(KEY) !== restored) throw new Error('Cannot undo: there have been changes since the restore.');
    if (previous === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, previous);
    replaced();
  });
  $('#view-backup h2').focus();
};

addEventListener('storage', (event) => {
  if (event.key !== KEY && event.key !== null) return;
  load();
  render();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && renderedOn !== today()) render(); // redraw only for a new day, so typing is not lost
});

load();
render();
navigator.serviceWorker?.register('./sw.js').catch(() => {});
