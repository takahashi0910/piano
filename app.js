const NS = "http://www.w3.org/2000/svg";
const score = document.querySelector("#score");
const generateButton = document.querySelector("#generateButton");
const playButton = document.querySelector("#playButton");
const playLabel = document.querySelector("#playLabel");
const tempo = document.querySelector("#tempo");
const tempoValue = document.querySelector("#tempoValue");
const progressBar = document.querySelector("#progressBar");
const exerciseNumber = document.querySelector("#exerciseNumber");
const scoreTitle = document.querySelector("#scoreTitle");
const rightHandLegend = document.querySelector("#rightHandLegend");
const leftHandLegend = document.querySelector("#leftHandLegend");
const chordOptions = document.querySelector("#chordOptions");
const chordSelectionStatus = document.querySelector("#chordSelectionStatus");

const MIN_NOTE = 60; // C4
const MAX_NOTE = 84; // C6
const MAX_MELODY_INTERVAL = 5; // Perfect fourth, in semitones
const naturalPitches = [0, 2, 4, 5, 7, 9, 11];
const accidentals = ["𝄫", "♭", "♮", "♯", "𝄪"];
const melodyPool = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84];
const roots = [
  { name: "C", midi: 0 }, { name: "C♯", midi: 1 }, { name: "D", midi: 2 },
  { name: "D♯", midi: 3 }, { name: "E", midi: 4 }, { name: "F", midi: 5 },
  { name: "F♯", midi: 6 }, { name: "G", midi: 7 }, { name: "G♯", midi: 8 },
  { name: "A", midi: 9 }, { name: "A♯", midi: 10 }, { name: "B", midi: 11 },
];
const chordQualities = [
  { suffix: "7", intervals: [0, 4, 7, 10] },
  { suffix: "M7", intervals: [0, 4, 7, 11] },
  { suffix: "m7", intervals: [0, 3, 7, 10] },
  { suffix: "mM7", intervals: [0, 3, 7, 11] },
];
const chordChoices = [];
for (const root of roots) {
  const group = document.createElement("div");
  group.className = "chord-options-group";
  for (const { suffix, intervals } of chordQualities) {
    const name = `${root.name}${suffix}`;
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = true;
    chordChoices.push({ name, tones: intervals.map(interval => root.midi + interval), checkbox });
    label.append(checkbox, name);
    group.append(label);
  }
  chordOptions.append(group);
}
let phrase = [];
let runNumber = 1;
let timers = [];
let audioContext;
const activeOscillators = new Set();

function randomItem(items) { return items[Math.floor(Math.random() * items.length)]; }

function createPhrase(availableChords) {
  let previous;
  return Array.from({ length: 16 }, (_, index) => {
    const candidatesForMelody = index === 0
      ? melodyPool
      : melodyPool.filter(note => Math.abs(note - previous) <= MAX_MELODY_INTERVAL);
    const melody = randomItem(candidatesForMelody);
    previous = melody;
    const currentChord = randomItem(availableChords);
    const candidates = [];
    const lowestCandidate = Math.max(MIN_NOTE, melody - 12);
    const highestCandidate = Math.min(MAX_NOTE, melody + 12);
    for (let midi = lowestCandidate; midi <= highestCandidate; midi += 1) {
      if (currentChord.tones.some(tone => (midi - tone + 120) % 12 === 0)) candidates.push(midi);
    }
    const lower = candidates.filter(note => note < melody);
    const harmony = randomItem(lower.length ? lower : candidates);
    return { melody, harmony, chord: currentChord.name };
  });
}

function createChordPhrase(availableChords, inversion) {
  return Array.from({ length: 16 }, () => {
    const { name, tones } = randomItem(availableChords);
    const rootStep = "CDEFGAB".indexOf(name[0]);
    // Place the lowest candidate in the octave starting at C4.
    const lowestOctave = Math.floor(tones[inversion] / 12);
    const candidates = tones.map((_, position) => {
      const degree = (position + inversion) % tones.length;
      const octave = Number(degree < inversion) - lowestOctave;
      const midi = MIN_NOTE + tones[degree] + octave * 12;
      // Keep the letter for each chord degree, including flats and double sharps.
      const step = rootStep + degree * 2 + octave * 7;
      const letter = (step % 7 + 7) % 7;
      const naturalMidi = MIN_NOTE + Math.floor(step / 7) * 12 + naturalPitches[letter];
      return { midi, step, accidental: midi - naturalMidi };
    });
    const highestNote = candidates.pop();
    const additionalNoteCount = randomItem([1, 2]);
    const voicing = Array.from({ length: additionalNoteCount }, () => {
      const index = Math.floor(Math.random() * candidates.length);
      return candidates.splice(index, 1)[0];
    }).sort((a, b) => a.midi - b.midi);
    voicing.push(highestNote);
    return { chord: name, voicing };
  });
}

function svgElement(tag, attrs = {}, text = "") {
  const element = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value));
  if (text) element.textContent = text;
  return element;
}

function noteY(midi) {
  const octave = Math.floor(midi / 12) - 5;
  const pc = midi % 12;
  const letter = naturalPitches.findLastIndex(pitch => pitch <= pc);
  return staffY(octave * 7 + letter);
}

function staffY(step) {
  return 188 - step * 7;
}

function drawLedgerLines(x, top, bottom, color) {
  for (let y = 188; y <= bottom; y += 14) {
    score.append(svgElement("line", { x1: x - 11, y1: y, x2: x + 11, y2: y, stroke: color, "stroke-width": .85 }));
  }
  for (let y = 104; y >= top; y -= 14) {
    score.append(svgElement("line", { x1: x - 11, y1: y, x2: x + 11, y2: y, stroke: color, "stroke-width": .85 }));
  }
}

function drawNotehead(x, y, color) {
  score.append(svgElement("ellipse", { cx: x, cy: y, rx: 7.5, ry: 5.2, fill: color, transform: `rotate(-18 ${x} ${y})` }));
}

function drawStem(x, top, bottom, color, stemUp) {
  const stemX = stemUp ? x + 6 : x - 6;
  score.append(svgElement("line", { x1: stemX, y1: stemUp ? bottom : top, x2: stemX, y2: stemUp ? top - 35 : bottom + 35, stroke: color, "stroke-width": 1.6 }));
}

function drawNote(x, midi, color, stemUp) {
  const y = noteY(midi);
  const pc = midi % 12;
  drawLedgerLines(x, y, y, color);
  if ([1, 3, 6, 8, 10].includes(pc)) {
    score.append(svgElement("text", { x: x - 15, y: y + 5, fill: color, "font-size": 16, "font-family": "serif" }, "♯"));
  }
  drawNotehead(x, y, color);
  drawStem(x, y, y, color, stemUp);
}

function drawChord(x, voicing, measureAccidentals) {
  const color = "#1e2925";
  const top = staffY(voicing.at(-1).step);
  const bottom = staffY(voicing[0].step);
  drawLedgerLines(x, top, bottom, color);
  let lastAccidentalY = Infinity;
  let accidentalColumn = 0;
  for (const { step, accidental } of voicing) {
    const y = staffY(step);
    if ((measureAccidentals.get(step) ?? 0) !== accidental) {
      accidentalColumn = lastAccidentalY - y < 21 ? 1 - accidentalColumn : 0;
      score.append(svgElement("text", { x: x - 12 - 12 * accidentalColumn, y: y + 5, fill: color, "font-size": 16, "text-anchor": "end" }, accidentals[accidental + 2]));
      measureAccidentals.set(step, accidental);
      lastAccidentalY = y;
    }
    drawNotehead(x, y, color);
  }
  drawStem(x, top, bottom, color, (top + bottom) / 2 > staffY(6));
}

function renderScore(practice) {
  const chordPractice = practice.value !== "melody";
  scoreTitle.textContent = chordPractice ? `右手コード弾き · ${practice.labels[0].textContent.trim()}` : "4 bars improvisation";
  rightHandLegend.textContent = chordPractice ? "右手のコード構成音" : "メロディー";
  leftHandLegend.hidden = chordPractice;
  score.replaceChildren();
  score.append(svgElement("rect", { width: 1160, height: 330, fill: "#fffdf8" }));
  score.append(svgElement("text", { x: 25, y: 43, fill: "#718f79", "font-size": 10, "font-weight": 700, "letter-spacing": 2 }, "MODERATO · 4/4"));
  const staffStart = 118;
  for (let line = 0; line < 5; line += 1) {
    score.append(svgElement("line", { x1: 28, y1: staffStart + line * 14, x2: 1132, y2: staffStart + line * 14, stroke: "#65706b", "stroke-width": .85 }));
  }
  score.append(svgElement("text", { x: 37, y: 168, fill: "#1e2925", "font-size": 76, "font-family": "serif" }, "𝄞"));
  score.append(svgElement("text", { x: 86, y: 141, fill: "#1e2925", "font-size": 28, "font-family": "serif", "text-anchor": "middle" }, "4"));
  score.append(svgElement("text", { x: 86, y: 170, fill: "#1e2925", "font-size": 28, "font-family": "serif", "text-anchor": "middle" }, "4"));

  const measureAccidentals = new Map();
  phrase.forEach((note, index) => {
    const x = 137.7 + index * 62.8;
    score.append(svgElement("line", { x1: x, y1: 99, x2: x, y2: 189, stroke: "#d7d2c7", "stroke-width": .55, "stroke-dasharray": "2 4" }));
    score.append(svgElement("text", { x, y: 80, fill: "#1e2925", "font-size": 12, "font-weight": 600, "text-anchor": "middle", "font-family": "Noto Sans JP, sans-serif" }, note.chord));
    if (chordPractice) {
      drawChord(x, note.voicing, measureAccidentals);
    } else {
      drawNote(x, note.melody, "#1e2925", true);
      drawNote(x, note.harmony, "#718f79", false);
    }
    if ((index + 1) % 4 === 0) {
      measureAccidentals.clear();
      const barX = x + 31.4;
      score.append(svgElement("line", { x1: barX, y1: staffStart, x2: barX, y2: staffStart + 56, stroke: "#1e2925", "stroke-width": index === 15 ? 3 : 1.4 }));
      score.append(svgElement("text", { x: barX - 8, y: 228, fill: "#9b9e98", "font-size": 9, "text-anchor": "end" }, String((index + 1) / 4)));
    }
  });
  const playingDirections = chordPractice ? "右手：転回形の最高音と、選ばれた下の1〜2音を同時に弾く" : "右手：メロディー　　左手：グリーンのコード構成音";
  score.append(svgElement("text", { x: 28, y: 292, fill: "#68716c", "font-size": 11 }, playingDirections));
  score.append(svgElement("line", { x1: 28, y1: 307, x2: 1132, y2: 307, stroke: "#d7d2c7" }));
}

function stopPlayback() {
  timers.forEach(clearTimeout);
  timers = [];
  for (const oscillator of activeOscillators) oscillator.stop();
  activeOscillators.clear();
  playLabel.textContent = "お手本を聴く";
  playButton.querySelector("span").textContent = "▶";
  progressBar.style.width = "0";
}

function playTone(midi, start, duration, gainValue) {
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = "triangle";
  oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(gainValue, start + .015);
  gain.gain.exponentialRampToValueAtTime(.001, start + duration);
  oscillator.connect(gain).connect(audioContext.destination);
  activeOscillators.add(oscillator);
  oscillator.addEventListener("ended", () => activeOscillators.delete(oscillator), { once: true });
  oscillator.start(start);
  oscillator.stop(start + duration);
}

function togglePlayback() {
  if (timers.length) return stopPlayback();
  audioContext ||= new AudioContext();
  const beat = 60 / Number(tempo.value);
  const now = audioContext.currentTime + .05;
  phrase.forEach((note, index) => {
    const start = now + index * beat;
    const duration = beat * .82;
    if (note.voicing) {
      for (const { midi } of note.voicing) playTone(midi, start, duration, .035);
    } else {
      playTone(note.melody, start, duration, .08);
      playTone(note.harmony, start, duration, .045);
    }
    timers.push(setTimeout(() => { progressBar.style.width = `${((index + 1) / phrase.length) * 100}%`; }, index * beat * 1000));
  });
  timers.push(setTimeout(stopPlayback, phrase.length * beat * 1000 + 100));
  playLabel.textContent = "停止する";
  playButton.querySelector("span").textContent = "■";
}

function regenerate() {
  const availableChords = chordChoices.filter(({ checkbox }) => checkbox.checked);
  if (!availableChords.length) return;
  const practice = document.querySelector('input[name="practice"]:checked');
  stopPlayback();
  phrase = practice.value === "melody" ? createPhrase(availableChords) : createChordPhrase(availableChords, Number(practice.value));
  exerciseNumber.textContent = String(runNumber).padStart(2, "0");
  runNumber += 1;
  renderScore(practice);
}

function updateChordSelection() {
  const hasSelection = chordChoices.some(({ checkbox }) => checkbox.checked);
  generateButton.disabled = !hasSelection;
  chordSelectionStatus.textContent = hasSelection ? "" : "譜面を生成するには、コードを1つ以上選択してください。";
}

function setAllChords(checked) {
  for (const { checkbox } of chordChoices) checkbox.checked = checked;
  updateChordSelection();
}

chordOptions.addEventListener("change", updateChordSelection);
document.querySelector("#selectAllChords").addEventListener("click", () => setAllChords(true));
document.querySelector("#clearAllChords").addEventListener("click", () => setAllChords(false));
generateButton.addEventListener("click", regenerate);
playButton.addEventListener("click", togglePlayback);
tempo.addEventListener("input", () => { tempoValue.textContent = `${tempo.value} BPM`; });
document.addEventListener("keydown", event => {
  if (event.code === "Space" && !event.target.closest("input, .chord-actions")) { event.preventDefault(); togglePlayback(); }
  if (event.key.toLowerCase() === "r") regenerate();
});

regenerate();
