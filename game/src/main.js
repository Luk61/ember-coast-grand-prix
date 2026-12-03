// The entry point: canvas, frame loop, and the wiring between input, race,
// render and sound. The race itself lives in race.js and never touches the
// DOM, so the same code runs headless in Node for testing.
import { PLAYER_CARS } from './config.js';
import { consumeClick, consumePress, createInput, endFrameInput, readDriveInput } from './input.js';
import { createRace, resetRace, startRace, STATE_COUNTDOWN, STATE_FINISHED, STATE_MENU, STATE_RACING, updateRace } from './race.js';
import { drawRace, MENU_CARDS, MENU_START_BUTTON } from './render.js';
import { createSound, playBeep, playFanfare, playWhoosh, setMuted, unlockSound, updateEngineSound } from './sound.js';
import { stageShot } from './shots.js';
import { driveAI } from './ai.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = 1280;
canvas.height = 720;

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') ?? 1) || 1;
const shotName = params.get('shot');

const race = createRace(seed);
const input = createInput(canvas);
const sound = createSound();
const ui = { mouse: input.mouse, selectedCar: 0 };
let frame = 0;
let lastTime = performance.now();
let wasBoosting = false;

if (shotName) {
  stageShot(shotName, race);
}

function pointInRect(point, rect) {
  return point && point.x >= rect.x && point.x <= rect.x + rect.w
    && point.y >= rect.y && point.y <= rect.y + rect.h;
}

function handleMenu(click) {
  for (let i = 0; i < MENU_CARDS.length; i += 1) {
    if (pointInRect(click, MENU_CARDS[i])) {
      ui.selectedCar = i;
      resetRace(race, i);
      return;
    }
  }
  if (pointInRect(click, MENU_START_BUTTON)) {
    resetRace(race, ui.selectedCar);
    startRace(race);
    unlockSound(sound);
  }
}

function handleKeys() {
  if (consumePress(input, 'KeyM')) {
    setMuted(sound, !sound.muted);
  }
  if (race.state === STATE_MENU) {
    if (consumePress(input, 'Digit1')) { ui.selectedCar = 0; resetRace(race, 0); }
    if (consumePress(input, 'Digit2')) { ui.selectedCar = 1; resetRace(race, 1); }
    if (consumePress(input, 'Digit3')) { ui.selectedCar = 2; resetRace(race, 2); }
    if (consumePress(input, 'Enter') || consumePress(input, 'Space')) {
      startRace(race);
      unlockSound(sound);
    }
    return;
  }
  if (consumePress(input, 'KeyP') && (race.state === STATE_RACING || race.state === STATE_COUNTDOWN)) {
    race.paused = !race.paused;
  }
  if (consumePress(input, 'KeyR')) {
    race.paused = false;
    resetRace(race, ui.selectedCar);
    startRace(race);
  }
}

function handleEvents() {
  for (const event of race.events) {
    if (event.type === 'beep') playBeep(sound, event.light === 3 ? 880 : 440, 0.14);
    else if (event.type === 'go') playBeep(sound, 880, 0.3);
    else if (event.type === 'finish') playFanfare(sound);
    else if (event.type === 'pad') playWhoosh(sound);
  }
  if (race.player.boosting && !wasBoosting) playWhoosh(sound);
  wasBoosting = race.player.boosting;
}

function tick(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  frame += 1;

  handleKeys();
  const click = consumeClick(input);
  if (race.state === STATE_MENU && click) handleMenu(click);
  if (click) unlockSound(sound);

  if (!race.frozen) {
    const ctrl = readDriveInput(input);
    updateRace(race, ctrl, driveAI, dt);
    handleEvents();
    updateEngineSound(sound, race.player.speed, race.player.boosting,
      race.state === STATE_RACING || race.state === STATE_FINISHED);
  }

  drawRace(ctx, race, ui, frame);
  document.getElementById('status').textContent =
    `Ember Coast Grand Prix. Lap ${race.player.lap} of 3. `
    + `Position ${race.player.finished ? 'finished' : ''}. `
    + `${Math.round(Math.abs(race.player.forwardSpeed) * 0.6)} kilometres per hour.`;
  endFrameInput(input);
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
