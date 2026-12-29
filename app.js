const STORAGE_KEY = 'pokeMnemonicState-v2';
const exportFormat = 'poke-mnemonic-custom-words';
const pokemonCount = 1025;
const defaultPokemonNumber = 149;
const maxWordAlternatives = 7;
const studyBatchSize = 50;
// Other cards shown before a missed or hard card comes back: enough to test memory, not short-term recall.
const studyRepeatGap = 15;
const generations = [
  { name: 'Generazione I', start: 1, end: 151 },
  { name: 'Generazione II', start: 152, end: 251 },
  { name: 'Generazione III', start: 252, end: 386 },
  { name: 'Generazione IV', start: 387, end: 493 },
  { name: 'Generazione V', start: 494, end: 649 },
  { name: 'Generazione VI', start: 650, end: 721 },
  { name: 'Generazione VII', start: 722, end: 809 },
  { name: 'Generazione VIII', start: 810, end: 905 },
  { name: 'Generazione IX', start: 906, end: 1025 }
];

let pokemonNames = [];
let verifiedWordMap = {};
const noVerifiedWordMessage = 'Nessuna parola verificata';

// Phonetic code: digraphs take precedence over single letters; vowels and other characters are ignored.
const phoneticDigits = {
  gn: 2, gl: 5, sc: 6, ch: 7, gh: 7,
  s: 0, z: 0,
  t: 1, d: 1,
  n: 2,
  m: 3,
  r: 4,
  l: 5,
  c: 6, g: 6,
  q: 7, k: 7, h: 7,
  f: 8, v: 8,
  p: 9, b: 9
};
const phoneticPattern = /gn|gl|sc|ch|gh|[sztdnmrlcgqkhfvpb]/g;

const defaultState = {
  mode: 'number',
  selectedNumber: defaultPokemonNumber,
  customWords: {},
  progress: {}
};

const state = loadState();
let studyQueue = [];
let currentStudyIndex = 0;
let studyCardEntry = null;
let studyStage = 'question';
let studyUsedHint = false;
let studyNextStart = 1;
let studySession = { type: 'batch', generationIndex: 0 };
let nextStudy = null;

function byId(id) {
  return document.getElementById(id);
}

function show(id) {
  byId(id).classList.remove('hidden');
}

function hide(id) {
  byId(id).classList.add('hidden');
}

function isHidden(id) {
  return byId(id).classList.contains('hidden');
}

function setStatus(element, text, isError = false) {
  element.textContent = text;
  element.classList.toggle('error', isError);
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function createButton(className, text, onClick) {
  const button = createElement('button', className, text);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

function cloneDefaultState() {
  return JSON.parse(JSON.stringify(defaultState));
}

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return cloneDefaultState();

  try {
    const parsed = JSON.parse(raw);
    return { ...cloneDefaultState(), ...parsed };
  } catch {
    return cloneDefaultState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

async function loadPokemonNames() {
  const response = await fetch('./pokemon-names.json?v=3');
  if (!response.ok) throw new Error(`Unable to load Pokémon names: ${response.status}`);
  const names = await response.json();
  if (!Array.isArray(names) || names.length !== pokemonCount
    || names.some((entry) => typeof entry.english !== 'string' || typeof entry.italian !== 'string')) {
    throw new Error('Pokémon name data is incomplete or invalid');
  }
  pokemonNames = names;
}

async function loadVerifiedWordMap() {
  const response = await fetch('./mnemonic-words.json?v=9');
  if (!response.ok) throw new Error(`Unable to load mnemonic words: ${response.status}`);
  const words = await response.json();
  if (!words || Array.isArray(words) || typeof words !== 'object'
    || Object.entries(words).some(([code, candidates]) =>
      !/^\d{3}$/.test(code)
      || !Array.isArray(candidates)
      || candidates.some((word) => typeof word !== 'string' || encodeWord(word) !== code))) {
    throw new Error('Mnemonic word data is incomplete or invalid');
  }
  verifiedWordMap = words;
}

function getPokemonBaseName(number) {
  const index = number - 1;
  const names = pokemonNames[index];
  if (!names) return `Pokémon ${number}`;
  return names.english === names.italian
    ? names.english
    : `${names.english} (${names.italian})`;
}

function getPokemonSprite(number) {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${number}.png`;
}

function normalizeWord(word) {
  return String(word || '').trim().toLowerCase();
}

function encodeWord(word) {
  const normalized = String(word || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return (normalized.match(phoneticPattern) || []).map((sound) => phoneticDigits[sound]).join('');
}

function buildCandidateWords(number) {
  return verifiedWordMap[formatPokedexNumber(number)] || [];
}

function generateWordForNumber(number) {
  const custom = normalizeWord(state.customWords[number]);
  if (custom) {
    return custom;
  }

  return buildCandidateWords(number)[0] || noVerifiedWordMessage;
}

function getWordAlternatives(number) {
  const custom = normalizeWord(state.customWords[number]);
  const candidates = buildCandidateWords(number).filter((candidate) => candidate && candidate !== custom);
  return (custom ? [custom, ...candidates] : candidates).slice(0, maxWordAlternatives);
}

function updateWordPreview(number) {
  const name = getPokemonBaseName(number);
  const word = generateWordForNumber(number);
  const sprite = byId('pokemonSprite');
  const customInput = byId('customWordInput');

  byId('pokemonName').textContent = name;
  byId('pokemonNumberLabel').textContent = `#${formatPokedexNumber(number)}`;
  byId('mainWord').textContent = word;
  customInput.value = state.customWords[number] || '';
  sprite.src = getPokemonSprite(number);
  sprite.alt = `${name} sprite`;

  const chips = getWordAlternatives(number).map((candidate) =>
    createButton(candidate === word ? 'chip active' : 'chip', candidate, () => {
      customInput.value = candidate;
      saveWord(number, candidate);
    }));
  byId('alternatives').replaceChildren(...(chips.length
    ? chips
    : [createElement('p', 'muted', 'Non ho trovato una parola del dizionario con questa corrispondenza esatta. Puoi inserirne una tua.')]));
}

function selectPokemon(number) {
  state.selectedNumber = number;
  updateWordPreview(number);
}

function clampPokemonNumber(number) {
  return Math.min(pokemonCount, Math.max(1, number));
}

function formatPokedexNumber(number) {
  return String(number).padStart(3, '0');
}

function setCustomWord(number, word) {
  if (word) state.customWords[number] = word;
  else delete state.customWords[number];
}

async function saveWord(number, word, status = byId('saveStatus')) {
  const previousWord = state.customWords[number];
  setCustomWord(number, normalizeWord(word));
  try {
    saveState();
  } catch (error) {
    setCustomWord(number, previousWord);
    console.error('Could not save the custom mnemonic word.', error);
    setStatus(status, 'Non è stato possibile salvare la parola in questo browser. Controlla lo spazio disponibile.', true);
    return false;
  }

  if (state.selectedNumber === number) updateWordPreview(number);
  renderWordTable();
  if (studyCardEntry === number) refreshStudyWord();

  setStatus(status, await protectSavedData());
  return true;
}

function refreshStudyWord() {
  renderStudyWordSuggestions(studyCardEntry);
  if (!isHidden('studyHint')) byId('studyHintText').textContent = generateWordForNumber(studyCardEntry);
}

// Asks the browser to keep the site's data and returns the matching "word saved" message.
async function protectSavedData() {
  try {
    const storage = navigator.storage;
    if (!storage || typeof storage.persist !== 'function') {
      return 'Parola salvata in questo browser. Il browser non offre la protezione dai rilasci automatici dei dati.';
    }

    const alreadyPersistent = typeof storage.persisted === 'function' && await storage.persisted();
    const persistent = alreadyPersistent || await storage.persist();
    return persistent
      ? 'Parola salvata in questo browser con protezione dalla rimozione automatica dei dati.'
      : 'Parola salvata in questo browser, ma il browser potrebbe rimuovere i dati se lo spazio scarseggia.';
  } catch (error) {
    console.error('Could not request persistent browser storage.', error);
    return 'Parola salvata in questo browser, ma non è stato possibile attivare la protezione dalla rimozione automatica.';
  }
}

function createWordRow(number) {
  const row = createElement('div', 'word-row', '');
  row.append(
    createElement('strong', '', `#${formatPokedexNumber(number)}`),
    createElement('span', '', getPokemonBaseName(number)),
    createElement('span', 'muted', state.customWords[number] || generateWordForNumber(number)),
    createButton('secondary-button', 'Apri', () => {
      byId('pokemonNumber').value = number;
      selectPokemon(number);
    })
  );
  return row;
}

function renderWordTable() {
  byId('wordTable').replaceChildren(...pokemonNames.map((_, index) => createWordRow(index + 1)));
}

function exportCustomWords() {
  const words = Object.entries(state.customWords)
    .map(([number, word]) => ({ number: Number(number), word: normalizeWord(word) }))
    .filter(({ number, word }) => Number.isInteger(number) && number >= 1 && number <= pokemonNames.length && word)
    .sort((left, right) => left.number - right.number)
    .map(({ number, word }) => ({
      number,
      pokedexNumber: formatPokedexNumber(number),
      pokemon: getPokemonBaseName(number),
      word
    }));
  const status = byId('exportWordsStatus');

  if (!words.length) {
    setStatus(status, 'Non ci sono ancora parole personalizzate da esportare.');
    return;
  }

  const backup = {
    format: exportFormat,
    version: 1,
    exportedAt: new Date().toISOString(),
    words
  };
  const file = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'custom-words.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus(status, `Esportate ${words.length} parole personalizzate in custom-words.json.`);
}

// Returns the words of an exported file by Pokédex number, or null if the file is not a valid export.
function parseExportedWords(text) {
  let backup;
  try {
    backup = JSON.parse(text);
  } catch {
    return null;
  }
  if (backup?.format !== exportFormat || backup.version !== 1 || !Array.isArray(backup.words)) return null;

  const words = {};
  for (const entry of backup.words) {
    const number = entry?.number;
    const word = typeof entry?.word === 'string' ? normalizeWord(entry.word) : '';
    if (!Number.isInteger(number) || number < 1 || number > pokemonCount || !word) return null;
    words[number] = word;
  }
  return words;
}

// Merges an exported file into the saved words; words for other numbers and the progress stay.
async function importCustomWords(file) {
  const status = byId('exportWordsStatus');
  let text;
  try {
    text = await file.text();
  } catch (error) {
    console.error('Could not read the file to import.', error);
    setStatus(status, 'Non è stato possibile leggere il file.', true);
    return;
  }

  const words = parseExportedWords(text);
  if (!words) {
    setStatus(status, 'Il file non è un’esportazione valida di Poké Mnemonic. Nessuna parola è stata modificata.', true);
    return;
  }

  const changed = Object.keys(words).filter((number) => normalizeWord(state.customWords[number]) !== words[number]);
  if (!changed.length) {
    setStatus(status, 'Nel file non ci sono parole nuove o diverse da importare.');
    return;
  }

  const replaced = changed.filter((number) => state.customWords[number]).length;
  const summary = `nuove: ${changed.length - replaced}, sostituite: ${replaced}`;
  if (!window.confirm(`Importare le parole dal file (${summary})? Le altre parole e i progressi non cambiano.`)) {
    setStatus(status, 'Importazione annullata.');
    return;
  }

  const previousWords = state.customWords;
  state.customWords = { ...previousWords, ...words };
  try {
    saveState();
  } catch (error) {
    state.customWords = previousWords;
    console.error('Could not save the imported mnemonic words.', error);
    setStatus(status, 'Non è stato possibile salvare le parole importate in questo browser. Controlla lo spazio disponibile.', true);
    return;
  }

  updateWordPreview(state.selectedNumber);
  renderWordTable();
  if (studyCardEntry) refreshStudyWord();
  setStatus(status, `Parole importate (${summary}).`);
  await protectSavedData();
}

function buildStudyQueue(start, end) {
  const queue = [];
  for (let number = start; number <= end; number += 1) {
    queue.push(number);
  }

  return shuffleStudyQueue(queue);
}

function shuffleStudyQueue(queue) {
  const shuffled = [...queue];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }

  return shuffled;
}

function formatStudyRange(start, end) {
  return `#${formatPokedexNumber(start)}–#${formatPokedexNumber(end)}`;
}

function getNextBatch() {
  const start = studyNextStart;
  const end = Math.min(start + studyBatchSize - 1, pokemonNames.length);
  return {
    start,
    end,
    label: `Studia i prossimi ${studyBatchSize} casuali · ${formatStudyRange(start, end)}`,
    session: { type: 'batch' }
  };
}

function getGenerationStudy(generationIndex) {
  const generation = generations[generationIndex];
  if (!generation) return null;
  return {
    start: generation.start,
    end: Math.min(generation.end, pokemonNames.length),
    label: `Studia ${generation.name}`,
    session: { type: 'generation', generationIndex }
  };
}

function startStudyRange({ start, end, session }) {
  startStudyQueue(buildStudyQueue(start, end), { ...session, start, end });
}

function startStudyQueue(queue, session) {
  studyQueue = queue;
  currentStudyIndex = 0;
  studySession = {
    ...session,
    total: queue.length,
    completedNumbers: new Set(),
    needsReviewNumbers: new Set(),
    hintedNumbers: new Set(),
    hardRepeatScheduled: new Set(),
    seenNumbers: new Set(),
    repeatAttempts: 0,
    repeatCounts: {},
    displayedIndex: -1
  };
  show('studyPanel');
  hide('studyComplete');
  byId('studyLearningBar').max = Math.max(queue.length, 1);
  updateStudyLearningProgress();
  if (!queue.length) {
    hide('studyCard');
    hide('stopStudyButton');
    byId('studyProgress').textContent = 'Sessione di studio';
    byId('studyCompleteTitle').textContent = 'Nessuna carta da studiare';
    byId('studyCompleteText').textContent = 'Scegli un gruppo, una generazione o un intervallo da studiare.';
    hide('nextStudyBatchButton');
    show('studyComplete');
  } else {
    show('studyCard');
    show('stopStudyButton');
    updateStudyCard();
  }
  byId('studyPanel').scrollIntoView({ behavior: 'auto', block: 'start' });
}

function updateStudyLearningProgress() {
  const completed = studySession.completedNumbers?.size || 0;
  const needsReview = studySession.needsReviewNumbers?.size || 0;
  const hintsUsed = studySession.hintedNumbers?.size || 0;
  const total = studySession.total || 0;
  const bar = byId('studyLearningBar');
  bar.max = Math.max(total, 1);
  bar.value = completed;
  bar.setAttribute('aria-label', `Progressi: ${completed} di ${total} Pokémon appresi`);
  byId('studyLearningStatus').textContent =
    `Appresi: ${completed}/${total} · Da ripetere: ${needsReview} · Aiuti usati: ${hintsUsed} · Ripetizioni: ${studySession.repeatAttempts || 0}`;
}

function stopStudy() {
  studyQueue = [];
  currentStudyIndex = 0;
  studyCardEntry = null;
  hide('studyPanel');
  hide('studyCard');
  hide('studyComplete');
  hide('stopStudyButton');
}

function updateStudyOptions() {
  const scope = byId('studyScope').value;
  byId('generationOption').classList.toggle('hidden', scope !== 'generation');
  byId('customRangeOption').classList.toggle('hidden', scope !== 'custom');
  const button = byId('studyButton');
  if (scope === 'batch') {
    button.textContent = getNextBatch().label;
  } else if (scope === 'generation') {
    button.textContent = 'Avvia la generazione';
  } else {
    button.textContent = 'Avvia l’intervallo';
  }
}

// The change event keeps the visible custom select in sync with its source.
function setSelectValue(id, value) {
  const select = byId(id);
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function initializeCustomSelects() {
  const wrappers = [...document.querySelectorAll('.custom-select')];

  function closeMenu(wrapper, restoreFocus = false) {
    const trigger = wrapper.querySelector('.custom-select-trigger');
    const menu = wrapper.querySelector('.custom-select-menu');
    menu.classList.add('hidden');
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus({ preventScroll: true });
  }

  function openMenu(wrapper, focusSelected = true) {
    wrappers.forEach((other) => {
      if (other !== wrapper) closeMenu(other);
    });
    const trigger = wrapper.querySelector('.custom-select-trigger');
    const menu = wrapper.querySelector('.custom-select-menu');
    menu.classList.remove('hidden');
    trigger.setAttribute('aria-expanded', 'true');
    const options = [...menu.querySelectorAll('[role="option"]')];
    const selected = options.find((option) => option.getAttribute('aria-selected') === 'true');
    const target = focusSelected ? selected || options[0] : options[0];
    if (target) target.focus({ preventScroll: true });
  }

  wrappers.forEach((wrapper) => {
    const select = byId(wrapper.dataset.selectId);
    const trigger = wrapper.querySelector('.custom-select-trigger');
    const value = wrapper.querySelector(`#${wrapper.dataset.selectId}Value`);
    const menu = wrapper.querySelector('.custom-select-menu');
    const options = [...select.options];

    menu.id = `${select.id}Listbox`;
    trigger.setAttribute('aria-controls', menu.id);
    options.forEach((option, index) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'custom-select-option';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(option.value === select.value));
      item.tabIndex = -1;
      item.textContent = option.textContent;
      item.addEventListener('click', () => {
        select.value = option.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        closeMenu(wrapper, true);
      });
      item.addEventListener('keydown', (event) => {
        const items = [...menu.querySelectorAll('[role="option"]')];
        const current = items.indexOf(item);
        let next = null;
        if (event.key === 'ArrowDown') next = (current + 1) % items.length;
        if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = items.length - 1;
        if (next !== null) {
          event.preventDefault();
          items[next].focus({ preventScroll: true });
        } else if (event.key === 'Escape') {
          event.preventDefault();
          closeMenu(wrapper, true);
        } else if (event.key === 'Tab') {
          closeMenu(wrapper);
        }
      });
      menu.appendChild(item);
    });

    function syncValue() {
      value.textContent = select.selectedOptions[0]?.textContent || '';
      menu.querySelectorAll('[role="option"]').forEach((item, index) => {
        item.setAttribute('aria-selected', String(options[index].value === select.value));
      });
    }

    select.addEventListener('change', syncValue);
    syncValue();
    trigger.addEventListener('click', () => {
      if (trigger.getAttribute('aria-expanded') === 'true') closeMenu(wrapper);
      else openMenu(wrapper);
    });
    trigger.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openMenu(wrapper, event.key !== 'ArrowDown');
        if (event.key === 'ArrowDown') {
          const selected = menu.querySelector('[aria-selected="true"]');
          const items = [...menu.querySelectorAll('[role="option"]')];
          const next = selected ? items[(items.indexOf(selected) + 1) % items.length] : items[0];
          if (next) next.focus({ preventScroll: true });
        }
      }
    });
  });

  document.addEventListener('pointerdown', (event) => {
    wrappers.forEach((wrapper) => {
      if (!wrapper.contains(event.target)) closeMenu(wrapper);
    });
  });
}

function startSelectedStudy() {
  state.mode = document.querySelector('.segment.active')?.dataset.mode || 'number';
  const scope = byId('studyScope').value;

  if (scope === 'generation') {
    startStudyRange(getGenerationStudy(Number(byId('studyGeneration').value)));
    return;
  }

  if (scope === 'custom') {
    const start = Number(byId('studyRangeStart').value);
    const end = Number(byId('studyRangeEnd').value);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > pokemonNames.length || start > end) {
      window.alert(`Inserisci un intervallo valido da #001 a #${formatPokedexNumber(pokemonNames.length)}, con il numero iniziale minore o uguale a quello finale.`);
      return;
    }
    startStudyRange({ start, end, session: { type: 'custom' } });
    return;
  }

  startStudyRange(getNextBatch());
}

function getProgressCounts(start, end) {
  const counts = { studied: 0, review: 0, correct: 0 };
  for (let number = start; number <= end; number += 1) {
    const entry = state.progress[number];
    if (!entry || !Number.isFinite(entry.lastScore)) continue;
    counts.studied += 1;
    if (entry.lastScore >= 2) counts.correct += 1;
    else counts.review += 1;
  }
  counts.total = end - start + 1;
  counts.notStudied = counts.total - counts.studied;
  return counts;
}

function createGenerationProgressRow(generation, generationIndex) {
  const end = Math.min(generation.end, pokemonNames.length);
  const counts = getProgressCounts(generation.start, end);

  const progress = document.createElement('progress');
  progress.max = counts.total;
  progress.value = counts.studied;
  progress.setAttribute('aria-label', `${generation.name}: ${counts.studied} Pokémon studiati su ${counts.total}`);

  const row = createElement('div', 'generation-progress-row', '');
  row.append(
    createElement('strong', '', generation.name),
    createElement('span', 'muted', formatStudyRange(generation.start, end)),
    createElement('span', '', `${counts.studied}/${counts.total} studiati · ${counts.review} da ripassare`),
    progress,
    createButton('secondary-button', 'Studia', () => {
      setSelectValue('studyScope', 'generation');
      setSelectValue('studyGeneration', String(generationIndex));
      startSelectedStudy();
    })
  );
  return row;
}

function renderProgressOverview() {
  const totalCounts = getProgressCounts(1, pokemonNames.length);
  byId('progressSummary').textContent = `Pokémon studiati: ${totalCounts.studied} di ${totalCounts.total} · Da ripassare: ${totalCounts.review} · Risposte corrette: ${totalCounts.correct} · Non ancora studiati: ${totalCounts.notStudied}`;
  byId('generationProgressList').replaceChildren(...generations.map(createGenerationProgressRow));
}

function refreshProgressOverview() {
  if (!isHidden('progressPanel')) renderProgressOverview();
}

function setScoreButtonsVisible(visible) {
  document.querySelectorAll('.score-button').forEach((button) => button.classList.toggle('hidden', !visible));
}

// Counts a repetition when a card already seen in this session comes up again.
function trackDisplayedCard(number) {
  studySession.displayedIndex = currentStudyIndex;
  if (studySession.seenNumbers.has(number)) {
    studySession.repeatCounts[number] = (studySession.repeatCounts[number] || 0) + 1;
    studySession.repeatAttempts += 1;
  } else {
    studySession.seenNumbers.add(number);
  }
}

function updateStudyCard() {
  if (!studyQueue.length) {
    hide('studyCard');
    return;
  }

  show('studyCard');
  hide('studyComplete');
  const number = studyQueue[currentStudyIndex];
  studyCardEntry = number;
  studyStage = 'question';
  if (studySession.displayedIndex !== currentStudyIndex) {
    studyUsedHint = false;
    trackDisplayedCard(number);
  }
  const attempt = (studySession.repeatCounts[number] || 0) + 1;
  const range = formatStudyRange(studySession.start, studySession.end);
  const repeat = attempt > 1 ? ` · Ripetizione ${attempt}` : '';
  byId('studyProgress').textContent = `Carta ${currentStudyIndex + 1} · ${range}${repeat}`;

  if (state.mode === 'number') {
    byId('studyLabel').textContent = 'Numero';
    byId('studyFrontText').textContent = `#${formatPokedexNumber(number)}`;
    byId('studyFace').setAttribute('aria-label', 'Indovina il Pokémon associato al numero');
    hideStudySprite();
  } else {
    byId('studyLabel').textContent = 'Pokémon';
    byId('studyFrontText').textContent = getPokemonBaseName(number);
    byId('studyFace').setAttribute('aria-label', 'Indovina il numero associato al Pokémon');
    loadStudySprite(number);
  }

  hide('studyHint');
  hide('studyHintNotice');
  hide('studyAnswer');
  hide('studyWordEditor');
  show('editStudyWordButton');
  byId('editStudyWordButton').setAttribute('aria-expanded', 'false');
  byId('studyWordStatus').textContent = '';
  show('studyRevealActions');
  setScoreButtonsVisible(false);
}

function hideStudySprite() {
  const sprite = byId('studySprite');
  sprite.hidden = true;
  sprite.dataset.requestedSrc = '';
  sprite.onload = null;
  sprite.onerror = null;
}

function loadStudySprite(number) {
  const sprite = byId('studySprite');
  const source = getPokemonSprite(number);
  sprite.hidden = true;
  sprite.dataset.requestedSrc = source;
  sprite.alt = `${getPokemonBaseName(number)} sprite`;
  sprite.onload = () => {
    if (sprite.dataset.requestedSrc === source) sprite.hidden = false;
  };
  sprite.onerror = () => {
    if (sprite.dataset.requestedSrc === source) sprite.hidden = true;
  };
  sprite.src = source;
  if (sprite.complete && sprite.naturalWidth > 0) sprite.hidden = false;
}

function showStudyHint() {
  if (studyStage === 'answer') return;
  byId('studyHintText').textContent = generateWordForNumber(studyCardEntry);
  show('studyHintNotice');
  show('studyHint');
  studyUsedHint = true;
  studySession.hintedNumbers.add(studyCardEntry);
  updateStudyLearningProgress();
  studyStage = 'hint';
}

function toggleStudyWordEditor(forceOpen) {
  const editor = byId('studyWordEditor');
  const button = byId('editStudyWordButton');
  const isOpen = forceOpen ?? editor.classList.contains('hidden');
  editor.classList.toggle('hidden', !isOpen);
  button.setAttribute('aria-expanded', String(isOpen));
  if (isOpen) {
    byId('studyWordInput').value = generateWordForNumber(studyCardEntry);
    renderStudyWordSuggestions(studyCardEntry);
    setStatus(byId('studyWordStatus'), '');
  }
}

function renderStudyWordSuggestions(number) {
  const suggestions = byId('studyWordSuggestions');
  const input = byId('studyWordInput');
  const selectedWord = normalizeWord(input.value);

  const chips = getWordAlternatives(number).map((word) => {
    const chip = createButton('chip', word, () => {
      input.value = word;
      setStatus(byId('studyWordStatus'), '');
      chips.forEach((other) => setChipSelected(other, other === chip));
    });
    setChipSelected(chip, word === selectedWord);
    return chip;
  });
  suggestions.replaceChildren(...(chips.length
    ? chips
    : [createElement('span', 'muted', 'Nessuna parola consigliata per questo numero. Puoi inserirne una tua.')]));
}

function setChipSelected(chip, selected) {
  chip.classList.toggle('active', selected);
  chip.setAttribute('aria-pressed', String(selected));
}

function revealStudyAnswer() {
  if (studyStage === 'answer') return;
  const number = studyCardEntry;
  const name = getPokemonBaseName(number);
  const answerText = byId('studyAnswerText');

  if (state.mode === 'number') {
    answerText.textContent = name;
    loadStudySprite(number);
  } else {
    answerText.textContent = `#${formatPokedexNumber(number)}`;
  }

  show('studyAnswer');
  hide('studyRevealActions');
  setScoreButtonsVisible(true);
  studyStage = 'answer';
}

function nextStudyCard() {
  currentStudyIndex += 1;
  if (currentStudyIndex >= studyQueue.length) completeStudySession();
  else updateStudyCard();
}

function getNextStudy() {
  if (studySession.type === 'batch') return getNextBatch();
  if (studySession.type === 'generation') return getGenerationStudy(studySession.generationIndex + 1);
  return null;
}

function getStudyCompleteText() {
  if (nextStudy) return 'Pronto per continuare?';
  return studySession.type === 'generation'
    ? 'Hai completato tutte le generazioni.'
    : 'Intervallo completato.';
}

function completeStudySession() {
  if (studySession.type === 'batch') {
    studyNextStart = studySession.end >= pokemonNames.length ? 1 : studySession.end + 1;
    updateStudyOptions();
  }
  nextStudy = getNextStudy();

  const range = formatStudyRange(studySession.start, studySession.end);
  hide('studyCard');
  hide('stopStudyButton');
  byId('studyProgress').textContent = `${range} completati`;
  byId('studyCompleteTitle').textContent = `${range} completati!`;
  byId('studyCompleteText').textContent = getStudyCompleteText();
  const nextButton = byId('nextStudyBatchButton');
  nextButton.textContent = nextStudy?.label || 'Continua lo studio';
  nextButton.classList.toggle('hidden', !nextStudy);
  show('studyComplete');
}

// A failed save must not block the session; warn once per session instead.
function saveStudyProgress() {
  try {
    saveState();
  } catch (error) {
    console.error('Could not save the study progress.', error);
    if (studySession.saveErrorShown) return;
    studySession.saveErrorShown = true;
    window.alert('Non è stato possibile salvare i progressi in questo browser. Puoi continuare a studiare, ma controlla lo spazio disponibile.');
  }
}

function registerStudyFeedback(score) {
  if (studyStage !== 'answer') return;
  const number = studyCardEntry;
  const grade = studyUsedHint ? Math.min(score, 2) : score;
  const existing = state.progress[number] || { streak: 0 };
  state.progress[number] = {
    streak: grade >= 2 ? (Number.isFinite(existing.streak) ? existing.streak : 0) + 1 : 0,
    lastScore: grade,
    usedHint: studyUsedHint
  };
  const shouldRepeat = grade === 1
    || (grade === 2 && !studySession.hardRepeatScheduled.has(number));
  if (grade === 2) studySession.hardRepeatScheduled.add(number);
  if (shouldRepeat) {
    studySession.needsReviewNumbers.add(number);
    studySession.completedNumbers.delete(number);
    const remainingCards = studyQueue.length - currentStudyIndex - 1;
    const repeatIndex = currentStudyIndex + 1 + Math.min(studyRepeatGap, remainingCards);
    studyQueue.splice(repeatIndex, 0, number);
  } else {
    studySession.needsReviewNumbers.delete(number);
    studySession.completedNumbers.add(number);
  }
  updateStudyLearningProgress();
  saveStudyProgress();
  updateStudyOptions();
  refreshProgressOverview();
  nextStudyCard();
}

function installServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  }
}

function attachWordEvents() {
  const numberInput = byId('pokemonNumber');
  byId('generateButton').addEventListener('click', () => {
    const number = clampPokemonNumber(Number(numberInput.value) || 1);
    numberInput.value = number;
    selectPokemon(number);
  });
  numberInput.addEventListener('change', () => {
    const value = Number(numberInput.value);
    if (Number.isFinite(value)) selectPokemon(clampPokemonNumber(value));
  });
  byId('saveWordButton').addEventListener('click', () => {
    saveWord(state.selectedNumber, byId('customWordInput').value);
  });
  byId('generateAllButton').addEventListener('click', renderWordTable);
  byId('exportWordsButton').addEventListener('click', exportCustomWords);

  const importInput = byId('importWordsFile');
  byId('importWordsButton').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', () => {
    const [file] = importInput.files;
    if (file) importCustomWords(file);
    importInput.value = ''; // lets the same file be chosen again
  });
}

function attachStudyEvents() {
  byId('studyScope').addEventListener('change', updateStudyOptions);
  byId('studyButton').addEventListener('click', startSelectedStudy);
  byId('stopStudyButton').addEventListener('click', stopStudy);
  byId('nextStudyBatchButton').addEventListener('click', () => startStudyRange(nextStudy));
  byId('showHintButton').addEventListener('click', showStudyHint);
  byId('showAnswerButton').addEventListener('click', revealStudyAnswer);

  const segments = document.querySelectorAll('.segment');
  segments.forEach((button) => {
    button.addEventListener('click', () => {
      segments.forEach((segment) => segment.classList.toggle('active', segment === button));
      state.mode = button.dataset.mode;
      if (studyQueue.length && isHidden('studyComplete')) updateStudyCard();
    });
  });

  document.querySelectorAll('.score-button').forEach((button) => {
    button.addEventListener('click', () => registerStudyFeedback(Number(button.dataset.score || 1)));
  });
}

function attachStudyWordEditorEvents() {
  const input = byId('studyWordInput');
  const status = byId('studyWordStatus');

  byId('editStudyWordButton').addEventListener('click', () => toggleStudyWordEditor());
  byId('cancelStudyWordEditButton').addEventListener('click', () => toggleStudyWordEditor(false));
  input.addEventListener('input', () => {
    setStatus(status, '');
    renderStudyWordSuggestions(studyCardEntry);
  });
  byId('saveStudyWordButton').addEventListener('click', async () => {
    if (!normalizeWord(input.value)) {
      setStatus(status, 'Inserisci una parola prima di salvarla.', true);
      return;
    }
    const saved = await saveWord(studyCardEntry, input.value, status);
    if (saved) toggleStudyWordEditor(false);
  });
}

function toggleProgressPanel(isOpen) {
  byId('progressPanel').classList.toggle('hidden', !isOpen);
  byId('progressButton').setAttribute('aria-expanded', String(isOpen));
  refreshProgressOverview();
}

function attachProgressEvents() {
  byId('progressButton').addEventListener('click', () => toggleProgressPanel(isHidden('progressPanel')));
  byId('closeProgressButton').addEventListener('click', () => toggleProgressPanel(false));
  byId('clearProgressButton').addEventListener('click', () => {
    state.progress = {};
    saveState();
    renderWordTable();
    updateStudyOptions();
    refreshProgressOverview();
  });
}

function attachInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    const installButton = byId('installButton');
    installButton.hidden = false;
    installButton.addEventListener('click', () => {
      event.prompt();
      installButton.hidden = true;
    }, { once: true });
  });
}

function attachEvents() {
  initializeCustomSelects();
  attachWordEvents();
  attachStudyEvents();
  attachStudyWordEditorEvents();
  attachProgressEvents();
  attachInstallPrompt();
}

async function init() {
  if (state.startupPokemonDefaultMigrated !== true) {
    if (Number(state.selectedNumber) === 25) state.selectedNumber = defaultPokemonNumber;
    state.startupPokemonDefaultMigrated = true;
    saveState();
  }
  state.selectedNumber = clampPokemonNumber(Number(state.selectedNumber) || defaultPokemonNumber);
  attachEvents();
  try {
    await Promise.all([loadPokemonNames(), loadVerifiedWordMap()]);
  } catch (error) {
    console.error('Could not load Pokémon or mnemonic word data.', error);
    window.alert('Non è stato possibile caricare i dati. Ricarica la pagina per riprovare.');
    return;
  }
  updateStudyOptions();
  renderWordTable();
  updateWordPreview(state.selectedNumber);
  installServiceWorker();
}

init();
