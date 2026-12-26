const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const WORLD_HEIGHT = 450;
let portraitExtra = 0;
let moveTarget = null,
  fieldPointer = null;
// Scale the entire falling path uniformly in portrait. Anchor the mapping at the player's head,
// so the time to reach the player stays comparable to landscape and desktop.
function displayY(y) {
  return (y * (370 + portraitExtra)) / 370;
}
function setPortraitHeight(h) {
  const next = Math.max(WORLD_HEIGHT, Math.round(h));
  if (canvas.height !== next) canvas.height = next;
  portraitExtra = next - WORLD_HEIGHT;
}
function drawPortraitExtension() {
  if (!portraitExtra) return;
  const g = ctx.createLinearGradient(0, 0, 0, portraitExtra);
  g.addColorStop(0, level === 1 ? "#20120f" : "#171127");
  g.addColorStop(1, level === 1 ? "#090707" : "#0d0a18");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 800, portraitExtra);
  const colors =
    level === 1
      ? ["rgba(255,120,30,.17)", "rgba(255,65,35,.12)"]
      : ["rgba(135,80,255,.21)", "rgba(70,120,255,.14)"];
  [140, 660].forEach((x, i) => {
    const glow = ctx.createRadialGradient(
      x,
      portraitExtra * 0.28,
      0,
      x,
      portraitExtra * 0.28,
      Math.max(260, portraitExtra * 0.7),
    );
    glow.addColorStop(0, colors[i]);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 800, portraitExtra);
  });
}

const scoreDisplay = document.getElementById("score");
const livesDisplay = document.getElementById("lives");
const startButton = document.getElementById("startButton");
const timerDisplay = document.getElementById("timer");
const progressBar = document.getElementById("progressBar");
const progressText = document.getElementById("progressText");
const nastyBar = document.getElementById("nastyBar");
const nastyStatus = document.getElementById("nastyStatus");

// Two independent arcade games. No timer, target or difficulty selection.
const names = ["", "QUIZ NIGHT", "NASTY AFTER DARK"];
const levelTitle = document.getElementById("levelTitle");
const mainTitle = document.querySelector("h1");
const subtitle = document.querySelector(".subtitle");
if (subtitle) subtitle.textContent = "Secret Santa 2026 edition";
let level = 1,
  score = 0,
  lives = 3,
  running = false,
  objects = [],
  keys = {},
  nastyTime = 0,
  lastNasty = -Infinity,
  facing = 1,
  walking = false,
  walkFrame = 0,
  popups = [],
  speechText = "",
  speechUntil = 0,
  speechPriority = 0,
  goodObjectsCollected = 0,
  lastGoodDialogue = "";
let elapsedPlay = 0,
  streak = 0,
  bestStreak = 0,
  lightningCount = 0,
  damageUntil = 0,
  spawnClock = 0,
  lastTime = 0,
  loopToken = 0,
  screen = "menu",
  reason = "";
let canResumeGame = false;
let nextSpawnIn = 0.6;
let objectiveItems = [],
  objectiveIndex = 0,
  completedRounds = 0,
  objectiveDrought = 0;
function resetObjective() {
  objectiveIndex = 0;
  objectiveDrought = 0;
  objectiveItems =
    level === 1 ? ["🎤", "📝", "🍺", "🍸"] : ["💿", "🎵", "🎧", "⚡"];
  if (level === 2 && completedRounds > 0) {
    for (let i = objectiveItems.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [objectiveItems[i], objectiveItems[j]] = [
        objectiveItems[j],
        objectiveItems[i],
      ];
    }
  }
}
let quizCollected = new Set();
function neededItems() {
  return level === 1
    ? objectiveItems.filter((e) => !quizCollected.has(e))
    : [objectiveItems[objectiveIndex]];
}
function advanceObjective(o) {
  if (level === 1) quizCollected.add(o.emoji);
  else if (o.emoji === objectiveItems[objectiveIndex]) objectiveIndex++;
  if ((level === 1 ? quizCollected.size : objectiveIndex) !== 4) return;
  completedRounds++;
  const bonus = level === 1 ? 500 : 750;
  score += bonus;
  addPopup((level === 1 ? "ROUND" : "SET") + " +" + bonus, 400, 155, "#94e37a");
  playSound("win");
  if (completedRounds % 3 === 0 && lives < 3) {
    lives++;
    addPopup("+1 LIFE", 400, 190, "#94e37a");
  }
  quizCollected.clear();
  resetObjective();
}
let spawnBag = [];
const MAX_OBJECTS = 6;
const player = { x: 370, y: 370, width: 60, height: 65, speed: 360 };
const comboMultiplier = () => Math.min(3, 1 + Math.floor(streak / 5) * 0.5);
const curves = {
  1: {
    speed: [200, 225, 260, 295, 350, 400, 480, 560, 600],
    interval: [750, 650, 550, 460, 400, 320, 270, 250],
  },
  2: {
    speed: [220, 245, 280, 320, 375, 430, 520, 600, 650],
    interval: [650, 570, 480, 420, 350, 290, 250, 230],
  },
};
function interpolate(t, x, y) {
  for (let i = 1; i < x.length; i++) {
    if (t <= x[i])
      return (
        y[i - 1] + ((y[i] - y[i - 1]) * (t - x[i - 1])) / (x[i] - x[i - 1])
      );
  }
  return y.at(-1);
}
function speed() {
  return interpolate(
    elapsedPlay,
    [0, 10, 20, 30, 45, 60, 90, 120, 150],
    curves[level].speed,
  );
}
function interval() {
  const base =
    interpolate(
      elapsedPlay,
      [0, 15, 30, 45, 60, 90, 120, 150],
      curves[level].interval,
    ) / 1000;
  // Natural timing, with a minimum gap to prevent crowded bursts.
  return Math.max(0.36, base * (0.85 + Math.random() * 0.3));
}
// Draw the quiz bar background
function drawBarBackground() {
  ctx.save();
  // Main dark background
  const bg = ctx.createLinearGradient(0, 0, 0, 450);
  bg.addColorStop(0, "#0d0a0a");
  bg.addColorStop(1, "#241515");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Upper wall / dark paneling
  ctx.fillStyle = "#090707";
  ctx.fillRect(0, 0, 800, 145);

  // Red-orange ambient glow
  const glow1 = ctx.createRadialGradient(140, 120, 10, 140, 120, 180);
  glow1.addColorStop(0, "rgba(255,120,30,0.18)");
  glow1.addColorStop(1, "rgba(255,120,30,0)");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, 800, 450);

  const glow2 = ctx.createRadialGradient(650, 110, 10, 650, 110, 170);
  glow2.addColorStop(0, "rgba(255,70,40,0.15)");
  glow2.addColorStop(1, "rgba(255,70,40,0)");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, 800, 450);

  // Wall posters / frames
  ctx.fillStyle = "#1b1010";
  ctx.fillRect(95, 28, 90, 72);
  ctx.fillRect(310, 35, 95, 62);
  ctx.fillRect(645, 25, 78, 78);

  ctx.strokeStyle = "#442323";
  ctx.lineWidth = 2;
  ctx.strokeRect(95, 28, 90, 72);
  ctx.strokeRect(310, 35, 95, 62);
  ctx.strokeRect(645, 25, 78, 78);

  // Simple poster details
  ctx.fillStyle = "#d98a2e";
  ctx.font = "bold 18px monospace";
  ctx.textAlign = "center";
  ctx.fillText("STELA", 140, 56);

  ctx.fillStyle = "#b63a30";
  ctx.fillRect(334, 53, 46, 18);
  ctx.fillStyle = "#f5c16a";
  ctx.font = "bold 11px monospace";
  ctx.fillText("LIVE", 357, 66);

  ctx.strokeStyle = "#5b2f2f";
  ctx.beginPath();
  ctx.arc(684, 64, 24, 0, Math.PI * 2);
  ctx.stroke();

  // Lower cream wall strip
  ctx.fillStyle = "#f2ddb4";
  ctx.fillRect(0, 145, 800, 95);

  // Long back shelf
  ctx.fillStyle = "#2a1814";
  ctx.fillRect(235, 155, 320, 10);
  ctx.fillRect(255, 198, 285, 10);

  // Bottles on shelves
  const bottleColors = [
    "#8bc34a",
    "#f4d35e",
    "#d96c3d",
    "#7fb3d5",
    "#9b59b6",
    "#e67e22",
    "#70ad47",
    "#c0392b",
  ];

  for (let i = 0; i < 8; i++) {
    const x = 250 + i * 36;
    ctx.fillStyle = bottleColors[i % bottleColors.length];
    ctx.fillRect(x, 126 + (i % 2) * 6 + 29, 8, 24);
    ctx.fillStyle = "#ddd1b1";
    ctx.fillRect(x + 2, 121 + (i % 2) * 6 + 29, 4, 6);
  }

  for (let i = 0; i < 7; i++) {
    const x = 272 + i * 34;
    ctx.fillStyle = bottleColors[(i + 3) % bottleColors.length];
    ctx.fillRect(x, 171 + (i % 2) * 5 + 28, 8, 20);
    ctx.fillStyle = "#ddd1b1";
    ctx.fillRect(x + 2, 166 + (i % 2) * 5 + 28, 4, 5);
  }

  // Small framed pictures on cream wall
  ctx.fillStyle = "#1e1313";
  ctx.fillRect(92, 166, 36, 24);
  ctx.fillRect(145, 171, 42, 28);
  ctx.fillRect(205, 168, 38, 24);

  ctx.strokeStyle = "#734242";
  ctx.strokeRect(92, 166, 36, 24);
  ctx.strokeRect(145, 171, 42, 28);
  ctx.strokeRect(205, 168, 38, 24);

  // Warm wall lamps
  function drawLamp(x, y) {
    ctx.fillStyle = "#1e1313";
    ctx.fillRect(x - 8, y - 5, 16, 10);

    const lampGlow = ctx.createRadialGradient(x, y, 4, x, y, 45);
    lampGlow.addColorStop(0, "rgba(255,193,94,0.85)");
    lampGlow.addColorStop(1, "rgba(255,193,94,0)");
    ctx.fillStyle = lampGlow;
    ctx.beginPath();
    ctx.arc(x, y, 45, 0, Math.PI * 2);
    ctx.fill();
  }

  drawLamp(55, 180);
  drawLamp(745, 180);

  // Speaker / DJ area on right
  ctx.fillStyle = "#111111";
  ctx.fillRect(695, 140, 35, 90);
  ctx.fillStyle = "#222";
  ctx.beginPath();
  ctx.arc(712, 170, 9, 0, Math.PI * 2);
  ctx.arc(712, 205, 12, 0, Math.PI * 2);
  ctx.fill();

  // Retro TV / logo area inspired by the 3rd photo
  ctx.fillStyle = "#1a1212";
  ctx.fillRect(565, 245, 92, 62);
  ctx.strokeStyle = "#3d2b2b";
  ctx.lineWidth = 3;
  ctx.strokeRect(565, 245, 92, 62);

  ctx.fillStyle = "#f4e2cc";
  ctx.fillRect(575, 255, 72, 42);

  // Tiny retro logo-ish shapes in black/red/orange
  ctx.fillStyle = "#111";
  ctx.fillRect(586, 267, 12, 16);
  ctx.fillRect(622, 266, 11, 17);

  ctx.fillStyle = "#c2332c";
  ctx.fillRect(603, 265, 14, 20);

  ctx.fillStyle = "#e3872d";
  ctx.fillRect(590, 286, 38, 4);

  // Bar counter top
  ctx.fillStyle = "#a95b2a";
  ctx.fillRect(0, 300, 800, 26);

  // Front of the bar
  const barFront = ctx.createLinearGradient(0, 326, 0, 395);
  barFront.addColorStop(0, "#161111");
  barFront.addColorStop(1, "#2a1d1d");
  ctx.fillStyle = barFront;
  ctx.fillRect(0, 326, 800, 69);

  // Vertical bar panels
  ctx.strokeStyle = "#3c2a2a";
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const x = i * 80;
    ctx.beginPath();
    ctx.moveTo(x, 326);
    ctx.lineTo(x, 395);
    ctx.stroke();
  }

  // Drinks and bar objects on the counter
  function drawBottle(x, y, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 10, 24);
    ctx.fillStyle = "#ddd1b1";
    ctx.fillRect(x + 3, y - 6, 4, 6);
  }

  function drawGlass(x, y) {
    ctx.fillStyle = "rgba(220,240,255,0.55)";
    ctx.fillRect(x, y, 12, 18);
    ctx.fillStyle = "#e8c36a";
    ctx.fillRect(x + 1, y + 8, 10, 8);
  }

  drawBottle(615, 274, "#7fb3d5");
  drawBottle(632, 272, "#8bc34a");
  drawBottle(650, 276, "#d96c3d");
  drawGlass(680, 281);
  drawGlass(698, 279);

  // Cocktail shaker
  ctx.fillStyle = "#b8b8b8";
  ctx.fillRect(725, 272, 16, 26);
  ctx.fillStyle = "#d8d8d8";
  ctx.fillRect(728, 266, 10, 7);

  // Small round table in foreground
  ctx.fillStyle = "#e3e3e3";
  ctx.beginPath();
  ctx.ellipse(620, 337, 28, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#9f9f9f";
  ctx.fillRect(617, 337, 6, 40);

  // Floor
  const floor = ctx.createLinearGradient(0, 395, 0, 450);
  floor.addColorStop(0, "#2a1a18");
  floor.addColorStop(1, "#120c0c");
  ctx.fillStyle = floor;
  ctx.fillRect(0, 395, 800, 55);

  // Audience / people silhouettes
  ctx.fillStyle = "rgba(20,12,12,0.95)";
  const crowd = [
    { x: 40, r: 22, h: 42 },
    { x: 95, r: 17, h: 34 },
    { x: 155, r: 24, h: 50 },
    { x: 235, r: 20, h: 40 },
    { x: 720, r: 22, h: 42 },
    { x: 770, r: 18, h: 36 },
  ];

  crowd.forEach((person) => {
    ctx.beginPath();
    ctx.arc(person.x, 345, person.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(person.x, 390, person.r + 10, person.h, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // Hanging ceiling lights
  for (let i = 0; i < 4; i++) {
    const x = 270 + i * 90;

    ctx.strokeStyle = "#1c1c1c";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 40);
    ctx.stroke();

    ctx.fillStyle = "#111";
    ctx.fillRect(x - 10, 40, 20, 18);

    const ceilingGlow = ctx.createRadialGradient(x, 60, 3, x, 60, 45);
    ceilingGlow.addColorStop(0, "rgba(255,184,82,0.7)");
    ceilingGlow.addColorStop(1, "rgba(255,184,82,0)");
    ctx.fillStyle = ceilingGlow;
    ctx.beginPath();
    ctx.arc(x, 60, 45, 0, Math.PI * 2);
    ctx.fill();
  }

  // Quiz title in a warm neon style
  ctx.fillStyle = "#f9a53a";
  ctx.font = "bold 20px monospace";
  ctx.textAlign = "left";
  ctx.fillText("QUIZ NIGHT", 24, 332);

  ctx.fillStyle = "#ff5b3f";
  ctx.font = "bold 14px monospace";
  ctx.fillText("AT MANU", 26, 350);
  // Dim the background for better gameplay visibility
  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.restore();
}

// Draw the DJ nightclub
function drawClubBackground() {
  ctx.save();

  const t = performance.now() / 1000;

  // Dark nightclub walls
  const wall = ctx.createLinearGradient(0, 0, 0, 450);
  wall.addColorStop(0, "#0c0b19");
  wall.addColorStop(1, "#20152e");

  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, 800, 450);

  // Neon wall strips
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? "#6b2767" : "#29446b";

    ctx.fillRect(220 + i * 37, 110, 7, 220);
  }

  // Animated purple spotlight
  ctx.fillStyle = "rgba(215, 49, 172, 0.12)";
  ctx.beginPath();
  ctx.moveTo(70, 0);
  ctx.lineTo(430 + Math.sin(t) * 100, 350);
  ctx.lineTo(170 + Math.sin(t) * 100, 350);
  ctx.closePath();
  ctx.fill();

  // Animated blue spotlight
  ctx.fillStyle = "rgba(66, 124, 219, 0.14)";
  ctx.beginPath();
  ctx.moveTo(730, 0);
  ctx.lineTo(370 + Math.cos(t) * 100, 350);
  ctx.lineTo(630 + Math.cos(t) * 100, 350);
  ctx.closePath();
  ctx.fill();

  // Disco ball
  ctx.fillStyle = "#777488";
  ctx.beginPath();
  ctx.arc(400, 40, 27, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();

  ctx.beginPath();
  ctx.arc(400, 40, 27, 0, Math.PI * 2);
  ctx.clip();

  for (let i = 0; i < 7; i++) {
    for (let j = 0; j < 7; j++) {
      ctx.fillStyle =
        (i + j + Math.floor(t * 3)) % 4 === 0 ? "#b9b7d0" : "#48465c";

      ctx.fillRect(374 + i * 8, 14 + j * 8, 6, 6);
    }
  }

  ctx.restore();

  // Neon nightclub sign
  ctx.fillStyle = "#131020";
  ctx.fillRect(225, 85, 350, 67);

  ctx.shadowColor = "#964cd6";
  ctx.shadowBlur = 12;
  ctx.strokeStyle = "#964cd6";
  ctx.lineWidth = 3;
  ctx.strokeRect(225, 85, 350, 67);

  ctx.fillStyle = "#d290ff";
  ctx.font = "bold 26px monospace";
  ctx.textAlign = "center";
  ctx.fillText("NASTY AFTER DARK", 400, 127);

  ctx.shadowBlur = 0;

  // Large speakers
  function drawSpeaker(x) {
    ctx.fillStyle = "#0c0b13";
    ctx.fillRect(x, 157, 110, 180);

    ctx.strokeStyle = "#383145";
    ctx.strokeRect(x, 157, 110, 180);

    const pulse = Math.sin(t * 9) * 2;

    ctx.fillStyle = "#23212e";

    ctx.beginPath();
    ctx.arc(x + 55, 200, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x + 55, 278, 36 + pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#535064";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#14121f";

    ctx.beginPath();
    ctx.arc(x + 55, 200, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x + 55, 278, 15, 0, Math.PI * 2);
    ctx.fill();
  }

  drawSpeaker(36);
  drawSpeaker(654);

  // DJ booth
  ctx.fillStyle = "#181322";
  ctx.fillRect(220, 230, 360, 102);

  ctx.strokeStyle = "#463050";
  ctx.strokeRect(220, 230, 360, 102);

  ctx.fillStyle = "#514059";
  ctx.fillRect(210, 224, 380, 12);

  // Vinyl turntables
  function drawTurntable(x) {
    ctx.fillStyle = "#121018";
    ctx.beginPath();
    ctx.ellipse(x, 225, 45, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#6b5e7d";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#b94991";
    ctx.beginPath();
    ctx.ellipse(x, 225, 12, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rotating record highlight
    ctx.fillStyle = "#9994ad";
    ctx.beginPath();
    ctx.arc(
      x + Math.cos(t * 4) * 29,
      225 + Math.sin(t * 4) * 8,
      2,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  drawTurntable(290);
  drawTurntable(510);

  // DJ mixer
  ctx.fillStyle = "#292332";
  ctx.fillRect(360, 211, 80, 20);

  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = "#aaa0b8";
    ctx.fillRect(368 + i * 12, 215, 4, 10);
  }

  // Animated equalizer
  const colors = ["#8036b3", "#b14692", "#385aaf"];

  for (let i = 0; i < 23; i++) {
    const height = 10 + Math.abs(Math.sin(t * 5 + i * 2.4)) * 45;

    ctx.fillStyle = colors[i % 3];

    ctx.fillRect(240 + i * 14, 309 - height, 8, height);
  }

  // Dance floor
  ctx.fillStyle = "#171021";
  ctx.fillRect(0, 337, 800, 113);

  ctx.strokeStyle = "#472958";
  ctx.lineWidth = 1;

  for (let i = 0; i < 9; i++) {
    ctx.beginPath();
    ctx.moveTo(400 + (i - 4) * 65, 337);
    ctx.lineTo(400 + (i - 4) * 160, 450);
    ctx.stroke();
  }

  [355, 384, 425].forEach((y) => {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(800, y);
    ctx.stroke();
  });

  // Crowd silhouettes
  ctx.fillStyle = "#0c0912";

  for (let i = 0; i < 16; i++) {
    const x = i * 53;
    const y = 449 + Math.sin(t * 3 + i) * 4;

    ctx.beginPath();
    ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dim the background only
  ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.restore();
}

// Choose which background to display
function drawBackground() {
  if (level === 1) {
    drawBarBackground();
  } else {
    drawClubBackground();
  }
}

// Draw our animated pixel-art character
function drawPlayer() {
  ctx.save();

  const isNasty = performance.now() < nastyTime;

  const step = walking ? Math.round(Math.sin(walkFrame) * 4) : 0;

  const bounce = walking
    ? Math.abs(Math.sin(walkFrame)) * 2
    : Math.sin(performance.now() / 350) * 0.7;

  ctx.translate(player.x + player.width / 2, player.y - bounce);

  ctx.scale(facing * 1.05, 0.88);
  ctx.translate(-25, 0);

  function pixel(color, x, y, w, h) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  // Hair
  pixel("#342821", 10, 0, 20, 4);
  pixel("#342821", 6, 4, 28, 8);
  pixel("#514037", 10, 4, 17, 3);

  // Face
  pixel("#d5a182", 6, 12, 28, 18);

  // Ears
  pixel("#bc876c", 3, 15, 3, 8);
  pixel("#bc876c", 34, 15, 3, 8);

  // Eyebrows
  pixel("#3b2921", 10, 14, 8, 3);
  pixel("#3b2921", 23, 14, 8, 3);

  // Eyes
  pixel("#292326", 13, 18, 3, 3);
  pixel("#292326", 25, 18, 3, 3);

  // Nose
  pixel("#bc876c", 19, 19, 3, 6);

  // Beard
  pixel("#463329", 6, 23, 5, 8);
  pixel("#463329", 29, 23, 5, 8);
  pixel("#463329", 10, 28, 20, 6);
  pixel("#463329", 15, 23, 10, 3);

  // Mouth
  if (isNasty) {
    pixel("#241719", 16, 26, 9, 5);
    pixel("#eee1d4", 17, 26, 7, 1);
  } else {
    pixel("#ca9278", 16, 27, 9, 2);
  }

  // Choose outfit depending on the level
  if (level === 1) {
    // Grey blazer
    pixel("#8f969f", 4, 35, 32, 23);

    // Blue shirt
    pixel("#b5cfe1", 14, 35, 12, 20);

    // Bow tie
    pixel("#252a32", 12, 35, 7, 6);
    pixel("#252a32", 22, 35, 7, 6);
    pixel("#252a32", 18, 37, 6, 3);

    // Jacket pattern
    pixel("#b6b9c0", 8, 35, 1, 23);
    pixel("#b6b9c0", 31, 35, 1, 23);
    pixel("#b6b9c0", 4, 45, 10, 1);
    pixel("#b6b9c0", 26, 45, 10, 1);
    pixel("#b6b9c0", 4, 52, 10, 1);
    pixel("#b6b9c0", 26, 52, 10, 1);
  } else {
    // Light blue T-shirt
    pixel("#a4c9eb", 4, 35, 32, 23);

    // Short sleeves
    pixel("#a4c9eb", 0, 36, 9, 11);
    pixel("#a4c9eb", 32, 36, 9, 11);

    // Visible left arm
    pixel("#d5a182", 2, 47, 6, 10);

    // T-shirt neckline
    pixel("#bc876c", 14, 35, 12, 3);
    pixel("#bc876c", 17, 38, 6, 2);

    // T-shirt shading
    pixel("#759bc2", 4, 55, 32, 3);
    pixel("#759bc2", 0, 45, 9, 2);

    // Small orange detail
    pixel("#e68c36", 27, 42, 4, 2);

    if (level === 2) {
      // DJ headphones
      pixel("#34343e", 3, 5, 4, 15);
      pixel("#34343e", 7, 0, 26, 4);
      pixel("#34343e", 33, 5, 4, 15);

      // Headphone cushions
      pixel("#24242d", 0, 13, 7, 13);
      pixel("#24242d", 33, 13, 7, 13);

      // Orange headphone accents
      pixel("#e68c36", 0, 16, 2, 7);
      pixel("#e68c36", 38, 16, 2, 7);
    }
  }

  // Choose trousers and shoes
  const pantsColor = level === 1 ? "#424550" : "#414956";

  const shoesColor = level === 1 ? "#17171d" : "#e1dfdc";

  // Animated left leg
  pixel(pantsColor, 7 + step, 58, 11, 12);
  pixel(shoesColor, 4 + step, 69, 14, 4);

  // Animated right leg
  pixel(pantsColor, 22 - step, 58, 11, 12);
  pixel(shoesColor, 22 - step, 69, 14, 4);

  // Arm animation depending on the level
  if (level === 1) {
    // Quiz host holding a microphone
    const micLift = isNasty ? -12 : 0;

    pixel("#8f969f", 32, 37, 8, 10);
    pixel("#d5a182", 36, 39 + micLift, 9, 9);

    // Microphone
    pixel("#60616b", 40, 27 + micLift, 4, 17);
    pixel("#bfc3cb", 37, 20 + micLift, 10, 9);
    pixel("#73757d", 38, 23 + micLift, 8, 1);
    pixel("#73757d", 38, 26 + micLift, 8, 1);
  } else {
    // DJ with a relaxed right arm
    pixel("#a4c9eb", 32, 36, 9, 11);
    pixel("#d5a182", 34, 47, 6, 10);
  }

  ctx.restore();
}

function objectHasRing(object) {
  return !object.good || rewardPoints[level][object.emoji] === 250;
}
function objectBounds(object) {
  return objectHasRing(object)
    ? { halfWidth: 22, above: 34, below: 10 }
    : { halfWidth: 16, above: 32, below: 3 };
}
function drawObjects() {
  ctx.save();

  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.filter = "none";

  ctx.font = "32px Arial";
  ctx.textAlign = "center";

  objects.forEach(function (object) {
    let glowColor = "#ffffff";
    let circleColor = "transparent";
    let showCircle = false;

    // Negative objects in all levels
    if (!object.good) {
      glowColor = "#ff4545";
      circleColor = "rgba(255, 69, 69, 0.25)";
      showCircle = true;
    } else if (rewardPoints[level][object.emoji] === 250) {
      glowColor = "#ffd76a";
      circleColor = "rgba(255, 215, 106, 0.20)";
      showCircle = true;
    }
    const centerY = displayY(object.y) - 12;
    ctx.textBaseline = "alphabetic";

    // Colored circle
    if (showCircle) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 10;

      ctx.beginPath();
      ctx.arc(object.x, centerY, 22, 0, Math.PI * 2);
      ctx.fillStyle = circleColor;
      ctx.fill();

      ctx.strokeStyle = glowColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Draw emoji
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = showCircle ? 12 : 5;
    ctx.fillStyle = "#ffffff";

    ctx.fillText(object.emoji, object.x, displayY(object.y));
  });

  ctx.restore();
}

// Create floating score text
function addPopup(text, x, y, color = "#f5d061") {
  popups.push({
    text: text,
    x: x,
    y: y,
    color: color,
    life: 1,
    maxLife: 1,
  });
}

// Update floating score text
function updatePopups(delta) {
  for (let i = popups.length - 1; i >= 0; i--) {
    const popup = popups[i];

    popup.y -= 40 * delta; // move upward
    popup.life -= delta; // count down life

    if (popup.life <= 0) {
      popups.splice(i, 1);
    }
  }
}

// Draw floating score text
function drawPopups() {
  ctx.save();

  ctx.textAlign = "center";
  ctx.font = "bold 22px monospace";

  popups.forEach(function (popup) {
    const alpha = popup.life / popup.maxLife;

    ctx.globalAlpha = alpha;
    ctx.fillStyle = popup.color;

    // optional subtle shadow
    ctx.shadowColor = popup.color;
    ctx.shadowBlur = 6;

    ctx.fillText(popup.text, popup.x, displayY(popup.y));
  });

  ctx.restore();
}

// Character dialogue for bad objects
const badObjectDialogue = {
  1: {
    "📱": "Без мобилни!",
    "❌": "Грешен одговор!",
    "👎": "Дисквалификација!",
    "🥱": "Досаден сум ви?",
  },

  2: {
    "🕓": "Уште една песна!",
    "🔇": "Прегласно е!",
    "🥱": "Дај друга песна!",
    "❌": "Нема нарачување!",
  },
};
const goodObjectDialogue = {
  1: [
    "Кој патувал, го знае ова прашање!",
    "Кој учел, го знае ова прашање!",
    "Кој читал, го знае ова прашање!",
    "Кој гледа филмови, го знае ова прашање!",
  ],

  2: ["Да ве чујам!", "Раце горе!", "Па каже!", "Дечкииии!"],
};

function reactToGoodObject() {
  goodObjectsCollected++;

  if (goodObjectsCollected % 4 !== 0) return;

  const availableDialogue = goodObjectDialogue[level].filter(
    (line) => line !== lastGoodDialogue,
  );

  const reaction =
    availableDialogue[Math.floor(Math.random() * availableDialogue.length)];

  if (performance.now() >= speechUntil) {
    say(reaction, 0, level === 1 ? 3000 : 2000);
    lastGoodDialogue = reaction;
  }
}
// Make the character speak
function say(text, priority = 1, duration = 2000) {
  const now = performance.now();

  if (now < speechUntil && priority < speechPriority) {
    return;
  }

  speechText = text;
  speechUntil = now + duration;
  speechPriority = priority;
}

// Draw the speech bubble
function drawSpeechBubble() {
  if (!speechText || performance.now() >= speechUntil) {
    return;
  }

  ctx.save();

  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;

  ctx.font = "bold 16px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const padding = 12;
  const bubbleWidth = ctx.measureText(speechText).width + padding * 2;

  const bubbleHeight = 32;

  const characterCenter = player.x + player.width / 2;

  // Keep the bubble inside the game screen
  const bubbleX = Math.max(
    8,
    Math.min(canvas.width - bubbleWidth - 8, characterCenter - bubbleWidth / 2),
  );

  const bubbleY = Math.max(8, player.y - 100);

  // Bubble shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
  ctx.fillRect(bubbleX + 3, bubbleY + 3, bubbleWidth, bubbleHeight);

  // Cream-colored bubble
  ctx.fillStyle = "#f7f0e5";
  ctx.fillRect(bubbleX, bubbleY, bubbleWidth, bubbleHeight);

  // Dark border
  ctx.strokeStyle = "#292326";
  ctx.lineWidth = 2;
  ctx.strokeRect(bubbleX, bubbleY, bubbleWidth, bubbleHeight);

  // Speech bubble tail
  const tailX = Math.max(
    bubbleX + 12,
    Math.min(bubbleX + bubbleWidth - 12, characterCenter),
  );

  ctx.fillStyle = "#f7f0e5";
  ctx.beginPath();
  ctx.moveTo(tailX - 7, bubbleY + bubbleHeight - 1);
  ctx.lineTo(characterCenter, bubbleY + bubbleHeight + 12);
  ctx.lineTo(tailX + 7, bubbleY + bubbleHeight - 1);
  ctx.closePath();
  ctx.fill();

  // Dialogue text
  ctx.fillStyle = "#292326";

  ctx.fillText(
    speechText,
    bubbleX + bubbleWidth / 2,
    bubbleY + bubbleHeight / 2,
  );

  ctx.restore();
}

// Display NASTY on screen
function drawNasty(time) {
  if (time < nastyTime) {
    ctx.fillStyle = "rgba(245, 208, 97, 0.18)";
    ctx.fillRect(0, 0, 800, canvas.height);

    ctx.fillStyle = "#f5d061";
    ctx.font = "bold 80px monospace";
    ctx.textAlign = "center";
    ctx.fillText("ЊЕСТИИИ!", 400, 235 + portraitExtra / 2);
  }
}

// Local MP3 soundtrack. One audio element, no synthesized sounds.
let music = true;
const soundtrack = new Audio();
soundtrack.loop = true;
soundtrack.preload = "auto";
soundtrack.volume = 0.4;
const musicFiles = {
  menu: "assets/music/meni.mp3",
  1: "assets/music/kviz.mp3",
  2: "assets/music/disko.mp3",
};
let currentTrack = null;
function stopMusic(reset = false) {
  soundtrack.pause();
  if (reset) {
    try {
      soundtrack.currentTime = 0;
    } catch (_) {}
  }
}
function syncMusic(restart = false) {
  const desired =
    screen === "playing" && running
      ? level
      : screen === "menu" ||
          screen === "scores" ||
          screen === "achievements" ||
          (screen === "rules" && !canResumeGame)
        ? "menu"
        : null;
  if (desired === null) {
    stopMusic();
    return;
  }
  if (currentTrack !== desired) {
    soundtrack.pause();
    soundtrack.src = musicFiles[desired];
    currentTrack = desired;
  } else if (restart) {
    try {
      soundtrack.currentTime = 0;
    } catch (_) {}
  }
  if (!music || document.hidden) {
    stopMusic();
    return;
  }
  if (soundtrack.paused) soundtrack.play().catch(() => {});
}
function playSound(kind) {} // No sound effects.
function tickMusic() {} // MP3 playback is independent of animation frames.
// Browsers may block audio until the first interaction.
document.addEventListener("click", () => syncMusic());
document.addEventListener("keydown", () => syncMusic());
soundtrack.addEventListener("error", () =>
  console.warn("Unable to load music:", musicFiles[currentTrack]),
);

// Themed pools and individual randomized spawning.
const pools = {
  1: { good: ["🎤", "🍺", "🍸", "📝"], bad: ["📱", "❌", "👎", "🥱"] },
  2: { good: ["💿", "🎧", "🎵", "⚡"], bad: ["🕓", "🔇", "🥱", "❌"] },
};
function choose(a) {
  return a[Math.floor(Math.random() * a.length)];
}
const rewardPoints = {
  1: { "🍺": 50, "🍸": 50, "📝": 100, "🎤": 250 },
  2: { "💿": 50, "🎵": 50, "🎧": 100, "⚡": 250 },
};
function weighted(items, weights) {
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r < 0) return items[i];
  }
  return items.at(-1);
}
// A shuffled 20-item bag maintains 35% rewards without fixed patterns.
function nextGood() {
  if (!spawnBag.length) {
    spawnBag = Array.from({ length: 20 }, (_, i) => i < 7);
    for (let i = spawnBag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [spawnBag[i], spawnBag[j]] = [spawnBag[j], spawnBag[i]];
    }
  }
  return spawnBag.pop();
}
function spawnObject() {
  if (objects.length >= MAX_OBJECTS) return false;
  // Spawn exactly one object at a time; no lanes or rows.
  let x;
  for (let i = 0; i < 12; i++) {
    const candidate = 25 + Math.random() * 750;
    if (!objects.some((o) => o.y < 65 && Math.abs(o.x - candidate) < 70)) {
      x = candidate;
      break;
    }
  }
  if (x === undefined) return false;
  const good = nextGood();
  let emoji;
  if (good) {
    const needed = neededItems();
    // Prevent long droughts of useful objective items, without adding more positives.
    emoji =
      objectiveDrought >= 5 && needed.length
        ? choose(needed)
        : weighted(Object.keys(rewardPoints[level]), [40, 30, 22, 8]);
    objectiveDrought = needed.includes(emoji) ? 0 : objectiveDrought + 1;
  } else emoji = choose(pools[level].bad);
  objects.push({
    x,
    y: -30,
    good,
    emoji,
    variation: 0.92 + Math.random() * 0.16,
  });
  return true;
}
function activateNasty() {
  if (!running || nastyCharge < 8) return;
  nastyCharge = 0;
  nastyTime = performance.now() + 1000;
  say("ЊЕСТИИИИ!", 3);
  objects = objects.filter((o) => o.good);
  score += 100;
  playSound("nasty");
  addPopup("+100", player.x + 30, player.y - 10, "#94e37a");
  updateHUD();
}
function collect(o) {
  streak++;
  bestStreak = Math.max(bestStreak, streak);
  nastyCharge = Math.min(8, nastyCharge + 1);
  const base = rewardPoints[level][o.emoji];
  const earned = Math.round(base * comboMultiplier());
  score += earned;
  playSound(base === 250 ? "rare" : "collect");
  addPopup(
    "+" + earned,
    o.x,
    o.y - 12,
    base === 250 ? "#ffd76a" : comboMultiplier() > 1 ? "#94e37a" : "#f5d061",
  );
  if (level === 2 && o.emoji === "⚡") lightningCount++;
  reactToGoodObject();
  advanceObjective(o);
}
function hit(o) {
  if (elapsedPlay < damageUntil) return;
  damageUntil = elapsedPlay + 0.8;
  streak = 0;
  lives--;
  playSound("hit");
  addPopup("-1 LIFE", o.x, o.y - 12, "#ff5555");
  say(badObjectDialogue[level][o.emoji], 1);
  if (lives <= 0) {
    reason = "GAME OVER";
    running = false;
  }
}
// Inclusive interval of a linear segment that overlaps a range, expressed as frame time 0..1.
function overlapInterval(a, b, min, max) {
  const d = b - a;
  if (Math.abs(d) < 1e-8) return a >= min && a <= max ? [0, 1] : null;
  const t1 = (min - a) / d,
    t2 = (max - a) / d;
  const lo = Math.max(0, Math.min(t1, t2)),
    hi = Math.min(1, Math.max(t1, t2));
  return lo <= hi ? [lo, hi] : null;
}
function sweptObjectContact(object, prevY, nextY, prevPlayerX, nextPlayerX) {
  const bounds = objectBounds(object);
  const playerTop = player.y + portraitExtra - 2;
  const playerBottom = player.y + portraitExtra + player.height;
  const xTimes = overlapInterval(
    object.x - prevPlayerX,
    object.x - nextPlayerX,
    -bounds.halfWidth,
    player.width + bounds.halfWidth,
  );
  const yTimes = overlapInterval(
    prevY,
    nextY,
    playerTop - bounds.below,
    playerBottom + bounds.above,
  );
  if (!xTimes || !yTimes) return null;
  const first = Math.max(xTimes[0], yTimes[0]);
  return first <= Math.min(xTimes[1], yTimes[1]) ? first : null;
}
function update(dt) {
  const prevPlayerX = player.x;
  elapsedPlay += dt;
  updatePopups(dt);
  walking = false;
  if (keys.ArrowLeft || keys.ArrowRight) {
    moveTarget = null;
    if (keys.ArrowLeft) {
      player.x -= player.speed * dt;
      facing = -1;
      walking = true;
    }
    if (keys.ArrowRight) {
      player.x += player.speed * dt;
      facing = 1;
      walking = true;
    }
  } else if (moveTarget !== null) {
    const delta = moveTarget - player.x,
      step = player.speed * dt;
    if (Math.abs(delta) <= step) {
      if (delta !== 0) facing = Math.sign(delta);
      player.x = moveTarget;
      walking = delta !== 0;
      moveTarget = null;
    } else {
      facing = Math.sign(delta);
      player.x += facing * step;
      walking = true;
    }
  }
  walkFrame = walking ? walkFrame + dt * 14 : 0;
  player.x = Math.max(0, Math.min(canvas.width - player.width, player.x));
  spawnClock += dt;
  if (spawnClock >= nextSpawnIn) {
    spawnClock = 0;
    nextSpawnIn = spawnObject() ? interval() : 0.12;
  }
  for (let i = objects.length - 1; i >= 0; i--) {
    const o = objects[i],
      oldY = o.y,
      prevY = displayY(oldY);
    o.y += speed() * o.variation * dt;
    const nextY = displayY(o.y),
      bounds = objectBounds(o);
    // Seal contact at the first intersecting frame, even if the player moves away afterwards.
    const contact = sweptObjectContact(o, prevY, nextY, prevPlayerX, player.x);
    if (contact !== null) {
      o.y = oldY + (o.y - oldY) * contact;
      objects.splice(i, 1);
      if (o.good) collect(o);
      else hit(o);
      if (!running) break;
    } else if (nextY + bounds.below >= canvas.height) {
      // Remove on reaching the floor, rather than lingering in the clipped area below the screen.
      objects.splice(i, 1);
    }
  }
}
function render(time) {
  ctx.clearRect(0, 0, 800, canvas.height);
  drawPortraitExtension();
  ctx.save();
  ctx.translate(0, portraitExtra);
  drawBackground();
  ctx.restore();
  drawObjects();
  ctx.save();
  ctx.translate(0, portraitExtra);
  if (elapsedPlay < damageUntil && Math.floor(elapsedPlay * 12) % 2)
    ctx.globalAlpha = 0.45;
  drawPlayer();
  ctx.restore();
  drawNasty(time);
  drawPopups();
  ctx.save();
  ctx.translate(0, portraitExtra);
  drawSpeechBubble();
  ctx.restore();
}
function frame(time, token) {
  if (token !== loopToken || !running) return;
  const dt = lastTime ? Math.min(0.05, (time - lastTime) / 1000) : 0;
  lastTime = time;
  update(dt);
  render(time);
  updateHUD();
  if (running) {
    tickMusic();
    requestAnimationFrame((t) => frame(t, token));
  } else endAttempt();
}

// Local records and achievements are separate from earlier campaign versions.
const storageKey = "nasty-two-arcades-rounds-v1";
let storageOK = true;
let data = {
  boards: { 1: [], 2: [] },
  achievements: {},
  played: {},
  seen: {},
  initials: "",
  sound: true,
  music: true,
};
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
  if (saved && typeof saved === "object") {
    data = { ...data, ...saved, boards: { ...data.boards, ...saved.boards } };
    for (const n of [1, 2])
      if (!Array.isArray(data.boards[n])) data.boards[n] = [];
  }
} catch (e) {
  storageOK = false;
}
music = data.music !== false;
function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(data));
  } catch (e) {
    storageOK = false;
  }
}
function best(n = level) {
  return data.boards[n][0]?.score || 0;
}
function fmt(n) {
  return Number(n).toLocaleString("en-US");
}
function duration(n) {
  return Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
}
const achievementDefs = {
  quiz: ["THE QUIZ MASTER", "Score 5,000 in Quiz without losing a life."],
  dj: ["FLAWLESS DJ", "Score 5,000 in DJ without losing a life."],
  streak: ["ABSOLUTELY NASTY", "Reach a ×3 combo."],
  edge: [
    "LIVING ON THE EDGE",
    "Earn 3,000 points after reaching your last life.",
  ],
  lightning: ["THUNDERSTRUCK", "Collect 3 lightning bolts in a run."],
  legend: ["THE NASTY LEGEND", "Score 10,000 in both games."],
  secret: ["SECRET ACHIEVEMENT", "???"],
};
let lastLifeScore = null;
let nastyCharge = 0;
function checkAchievements() {
  if (level === 1 && score >= 5000 && lives === 3)
    data.achievements.quiz = true;
  if (level === 2 && score >= 5000 && lives === 3) data.achievements.dj = true;
  if (bestStreak >= 20) data.achievements.streak = true;
  if (lives === 1 && lastLifeScore === null) lastLifeScore = score;
  if (lastLifeScore !== null && score - lastLifeScore >= 3000)
    data.achievements.edge = true;
  if (lightningCount >= 3) data.achievements.lightning = true;
  if (level === 1 && score >= 3000 && bestStreak >= 10 && lives === 3)
    data.achievements.secret = true;
  if ([1, 2].every((n) => Math.max(best(n), n === level ? score : 0) >= 10000))
    data.achievements.legend = true;
}

// Use existing HTML/CSS; construct new menus and HUD without changing other files.
const gameInfo = scoreDisplay.closest(".game-info"),
  progressContainer = progressBar.closest(".meter-container"),
  nastyContainer = nastyBar.closest(".meter-container");
const controlHint = document.querySelector("body > p.instructions");
const difficultyMenu = document.getElementById("difficultyMenu");
if (difficultyMenu) difficultyMenu.hidden = true;
document
  .querySelectorAll("[data-difficulty]")
  .forEach((b) => (b.hidden = true));
progressContainer.hidden = true;
startButton.hidden = true;
timerDisplay.previousElementSibling.textContent = "COMBO";
const bestStat = document.createElement("div");
bestStat.innerHTML =
  '<span class="stat-label">BEST</span><span id="arcadeBest">0</span>';
gameInfo.insertBefore(bestStat, livesDisplay.parentElement);
const bestDisplay = bestStat.lastElementChild;
const recordMeter = document.createElement("div");
recordMeter.className = "meter-container";
recordMeter.innerHTML =
  '<div class="meter-label"><span>PERSONAL BEST</span><span id="recordText"></span></div><div class="meter-track"><div id="recordBar" style="height:100%;width:0%;background:#f5d061"></div></div>';
gameInfo.after(recordMeter);
const recordText = recordMeter.querySelector("#recordText"),
  recordBar = recordMeter.querySelector("#recordBar");
const objectiveHud = document.createElement("section");
objectiveHud.style.cssText = "max-width:800px;margin:10px auto;color:#f5d061";
objectiveHud.id = "desktopObjective";
objectiveHud.innerHTML =
  '<div id="objectiveHeading" style="font-size:13px;margin-bottom:5px"></div><div id="objectiveSlots" style="display:flex;justify-content:center;gap:8px;align-items:center"></div><div id="objectiveHint" style="font-size:12px;color:#c7ada0;margin-top:5px"></div>';
recordMeter.after(objectiveHud);
const objectiveHeading = objectiveHud.querySelector("#objectiveHeading"),
  objectiveSlots = objectiveHud.querySelector("#objectiveSlots"),
  objectiveHint = objectiveHud.querySelector("#objectiveHint");
let objectiveSignature = "";
function updateObjectiveHUD() {
  const signature = JSON.stringify([
    level,
    objectiveItems,
    objectiveIndex,
    [...quizCollected],
    completedRounds,
  ]);
  if (signature === objectiveSignature) return;
  objectiveSignature = signature;
  objectiveHeading.textContent =
    level === 1 ? "COMPLETE THE QUIZ ROUND · +500" : "BUILD YOUR SET · +750";
  objectiveSlots.replaceChildren();
  objectiveItems.forEach((emoji, i) => {
    const done = level === 1 ? quizCollected.has(emoji) : i < objectiveIndex;
    const next = level === 2 && i === objectiveIndex;
    const tile = document.createElement("span");
    tile.textContent = emoji + (done ? " ✓" : "");
    tile.style.cssText =
      "min-width:55px;padding:7px 10px;font-size:24px;border:2px solid " +
      (done ? "#94e37a" : next ? "#f5d061" : "#76502e") +
      ";background:" +
      (done ? "#253727" : next ? "#483823" : "#241b17") +
      ";opacity:" +
      (level === 2 && !done && !next ? ".55" : "1");
    if (level === 2 && i > 0) {
      const arrow = document.createElement("span");
      arrow.textContent = "→";
      objectiveSlots.append(arrow);
    }
    objectiveSlots.append(tile);
  });
  objectiveHint.textContent =
    (level === 1 ? "ROUNDS" : "SETS") +
    " COMPLETED: " +
    completedRounds +
    " · NEXT LIFE REWARD: " +
    (3 - (completedRounds % 3)) +
    " MORE";
}
const panel = document.createElement("section");
panel.id = "arcadePanel";
panel.style.cssText =
  "max-width:800px;margin:12px auto;padding:22px;border:2px solid #d17b37;background:#151010;color:#f5d061";
canvas.before(panel);
const actions = document.createElement("div");
actions.style.cssText = "max-width:800px;margin:10px auto";
startButton.after(actions);
const audioControls = document.createElement("div");
audioControls.id = "audioControls";
audioControls.style.cssText = "margin:10px auto";
actions.after(audioControls);
const desktopControls = document.createElement("div");
desktopControls.id = "desktopControls";
actions.before(desktopControls);
desktopControls.append(actions, audioControls);

const style = document.createElement("style");
style.textContent =
  "[hidden]{display:none!important} #arcadePanel button,#arcadeActions button{max-width:100%;white-space:normal} .menu-card{margin:14px 0 20px} .arcade-choice{display:block;width:100%;text-align:left;border:1px solid #76502e;background:#261b18;color:#f5d061;padding:18px;margin:0;font-size:18px} .arcade-choice small{display:block;color:#c7ada0;font-size:13px;margin-top:6px;font-weight:normal} .arcade-choice.dj{background:#22172e;border-color:#6b4b9c;color:#e7d6ff} .arcade-choice.dj small{color:#c9b4ea} .mini-help{display:inline-block;margin:8px 0 0 auto;padding:7px 12px;font-size:12px;background:#241b17;color:#f5d061;border:1px solid #76502e} .utility-btn{background:#1f2d29;color:#a8f0d2;border:1px solid #3b7d6a} #arcadePanel table{width:100%;border-collapse:collapse;color:#eee;font-size:14px} #arcadePanel td,#arcadePanel th{padding:10px 4px;border-bottom:1px solid #51372c;text-align:left} #arcadePanel p{line-height:1.45} .special-message{margin-top:18px;text-align:center} .special-message strong{display:block;font-size:24px;color:#f5d061;margin-bottom:6px}";
style.textContent +=
  "\n#arcadePanel .game-menu-card{--accent:#e98a43;--card:#281b15;display:flex;align-items:center;justify-content:space-between;gap:16px;text-align:left;background:var(--card);border:1px solid var(--accent);padding:18px;margin:14px 0;color:var(--accent)}\n#arcadePanel .game-menu-card.dj{--accent:#b994ee;--card:#251a35}\n.game-menu-info{flex:1;min-width:0}.game-menu-info h3{font-size:18px;margin:0 0 8px;color:var(--accent)}.game-menu-info small{font-size:13px;color:#c7ada0;line-height:1.5}.dj .game-menu-info small{color:#c9b4ea}\n.game-menu-controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap}\n#arcadePanel .game-play,#arcadePanel .game-help{margin:0;border:1px solid var(--accent);font-size:13px;padding:10px 14px;white-space:nowrap}\n#arcadePanel .game-play{background:var(--accent);color:#151010;min-width:76px}#arcadePanel .game-help{background:transparent;color:var(--accent);font-size:11px;padding:10px}\n#arcadePanel .game-play:hover,#arcadePanel .game-help:hover{filter:brightness(1.25)}\n#arcadePanel .utility-btn{margin:0;padding:12px 18px;font-size:13px;background:#20352f;color:#9cdec6;border:1px solid #528c78}#arcadePanel .utility-btn:hover{background:#315347}\n#arcadePanel button:focus-visible{outline:2px solid #fff;outline-offset:3px}\n@media(max-width:600px){#arcadePanel .game-menu-card{flex-direction:column;align-items:flex-start;gap:12px;padding:14px}.game-menu-controls{width:100%}}\n";
style.textContent +=
  "\n#arcadePanel.retro-menu{background:transparent;border:0;padding:8px 0 0;margin:14px auto;max-width:800px}\n#arcadePanel.retro-menu > h2{color:#f5d061;margin:0 0 20px;font-size:16px;letter-spacing:2px}\n.retro-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}\n#arcadePanel .retro-card{--accent:#e98a43;--card:#281711;min-width:0;overflow:hidden;border:1px solid var(--accent);border-radius:5px;background:var(--card);text-align:center;box-shadow:0 8px 22px #0005}\n#arcadePanel .retro-card.dj{--accent:#bc94ff;--card:#21152f}\n#arcadePanel .retro-cover{display:block;width:100%;height:auto;aspect-ratio:580/450;border:0;border-bottom:1px solid var(--accent);background:var(--card);image-rendering:pixelated;max-width:none}\n.retro-info{padding:18px 20px 14px;display:flex;flex-direction:column;align-items:center;gap:8px}\n.retro-info h3{margin:0 0 4px;color:var(--accent);font-size:clamp(15px,2.4vw,20px);line-height:1.2;min-height:1.2em}\n.retro-best-label{color:#c7b6aa;font-size:11px;letter-spacing:1.4px}\n.retro-best{color:#f6e7d9;font-size:25px;font-weight:bold;font-variant-numeric:tabular-nums;margin-bottom:5px}\n#arcadePanel .retro-play{background:var(--accent);color:#151010;border:1px solid var(--accent);border-radius:3px;width:100%;margin:0;padding:12px 16px;font-size:16px;letter-spacing:2px;transition:filter .15s,transform .15s}\n#arcadePanel .retro-play:hover{filter:brightness(1.15);transform:translateY(-1px)}\n#arcadePanel .retro-help{background:transparent;color:var(--accent);border:0;margin:0;padding:6px 10px;font-size:12px;font-weight:normal;text-decoration:underline;text-underline-offset:3px}\n#arcadePanel .retro-help:hover{color:#fff}\n.retro-utilities{display:flex;justify-content:center;gap:12px;flex-wrap:wrap;margin:22px 0 18px}\n#arcadePanel .retro-menu-footer{border-top:1px solid #473638;padding:18px 0 0;margin:0;color:#c2ad91;font-size:14px}\n#arcadePanel .retro-menu-footer strong{display:block;color:#f5d061;font-size:21px;margin-bottom:6px}\n@media(max-width:520px){.retro-grid{grid-template-columns:1fr;gap:16px}.retro-info{padding:14px}.retro-cover{max-height:240px;object-fit:cover}body:has(.retro-menu:not([hidden])) h1{font-size:28px;letter-spacing:2px}}\n@media(prefers-reduced-motion:reduce){#arcadePanel .retro-play{transition:none}}\n";
style.textContent +=
  "\n/* Desktop viewport layout: keep the canvas's logical 800 x 450 dimensions. */\nbody{padding:clamp(8px,1.5vh,18px) 15px}\nbody>h1{margin:0 0 5px;font-size:clamp(24px,4.5vh,38px);line-height:1.15}\nbody>.subtitle{margin:4px 0 10px;font-size:13px}\nbody>#levelTitle:empty{display:none}\n#desktopControls{display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:6px;margin:4px auto;max-width:100%}\n#desktopControls>#arcadeActions,#desktopControls>div{margin:0!important;display:flex;justify-content:center;gap:6px;flex-wrap:wrap}\n#desktopControls button{margin:0!important;padding:8px 13px!important;font-size:12px!important;min-height:34px}\n#arcadePanel.retro-menu{margin:6px auto;padding:0;max-width:min(800px,calc(100vw - 30px))}\n#arcadePanel.retro-menu>h2{margin:0 0 10px}\n#arcadePanel .retro-cover{height:clamp(105px,29vh,250px);width:100%;aspect-ratio:auto;object-fit:cover;object-position:center 45%}\n.retro-info{padding:10px 14px 8px;gap:4px}\n.retro-info h3{margin:0 0 2px;font-size:clamp(14px,2.4vh,20px)}\n.retro-best{font-size:22px;margin:0}\n#arcadePanel .retro-play{padding:8px 12px;font-size:14px}\n#arcadePanel .retro-help{padding:5px 8px}\n.retro-utilities{margin:12px 0 10px;gap:8px}\n#arcadePanel .utility-btn{padding:8px 12px;font-size:12px}\n#arcadePanel .retro-menu-footer{padding:10px 0 0;font-size:12px}\n#arcadePanel .retro-menu-footer strong{font-size:19px;margin-bottom:3px}\nbody.desktop-playing{display:flex;flex-direction:column;align-items:center;gap:6px;padding:8px 15px}\nbody.desktop-playing>h1{font-size:22px;letter-spacing:2px;margin:0;line-height:1.1}\nbody.desktop-playing>.subtitle{display:none}\nbody.desktop-playing>#levelTitle{margin:0;font-size:14px;line-height:1.2}\nbody.desktop-playing .game-info{width:min(800px,100%);margin:0;font-size:22px;line-height:1.1}\nbody.desktop-playing .stat-label{font-size:11px;margin-bottom:3px}\nbody.desktop-playing .meter-container{width:min(800px,100%);margin:0}\nbody.desktop-playing .meter-label{font-size:11px;margin-bottom:3px}\nbody.desktop-playing .meter-track{height:8px}\nbody.desktop-playing #desktopObjective{margin:0!important;width:min(800px,100%)}\nbody.desktop-playing #objectiveHeading{margin-bottom:2px!important;font-size:11px!important}\nbody.desktop-playing #objectiveSlots{gap:5px!important}\nbody.desktop-playing #objectiveSlots>span{padding:3px 7px!important;min-width:38px!important;font-size:18px!important}\nbody.desktop-playing #objectiveHint{margin-top:3px!important;font-size:11px!important}\nbody.desktop-playing #gameCanvas{display:block;flex:none;width:var(--play-width,800px);max-width:100%;height:auto;aspect-ratio:800/450;margin:0;image-rendering:pixelated}\nbody.desktop-playing #desktopControls{margin:0}\nbody.desktop-playing>p.instructions{margin:0;font-size:11px;line-height:1.2}\n@media(max-width:520px){#arcadePanel .retro-cover{height:160px}.retro-grid{grid-template-columns:1fr}}\n";
document.head.append(style);
actions.id = "arcadeActions";

function button(parent, text, fn, secondary = false) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.style.cssText =
    "margin:5px;padding:12px 18px;font-size:15px;" +
    (secondary
      ? "background:#392820;color:#f5d061;border:1px solid #76502e;"
      : "");
  b.addEventListener("click", () => {
    b.blur();
    fn();
  });
  parent.append(b);
  return b;
}
function refreshAudio() {
  audioControls.replaceChildren();
  const b = button(
    audioControls,
    "MUSIC: " + (music ? "ON" : "OFF"),
    () => {
      music = !music;
      data.music = music;
      save();
      refreshAudio();
      syncMusic();
    },
    true,
  );
  b.setAttribute("aria-pressed", String(music));
}

function pauseLoop() {
  stopMusic();
  running = false;
  loopToken++;
  keys = {};
  moveTarget = null;
  fieldPointer = null;
  lastTime = 0;
}
function resumeGame() {
  screen = "playing";
  displayGame(true);
  playingActions();
  running = true;
  syncMusic();
  lastTime = 0;
  keys = {};
  const token = ++loopToken;
  requestAnimationFrame((t) => frame(t, token));
}
function showPauseMenu() {
  if (!running) return;
  pauseLoop();
  canResumeGame = true;
  screen = "pause";
  if (touchQuery.matches) {
    showMobilePause();
    return;
  }
  displayGame(false);
  actions.replaceChildren();
  levelTitle.textContent = names[level];
  panel.innerHTML = "<h2>PAUSED</h2>";
  button(panel, "RESUME GAME", resumeGame);
  button(panel, "HOW TO PLAY", showRules, true);
  button(
    panel,
    "MAIN MENU",
    () => {
      if (confirm("Leave this run? Its score will not be recorded."))
        showMenu();
    },
    true,
  );
}
function fitDesktopCanvas() {
  if (!document.body.classList.contains("desktop-playing")) return;
  const otherHeight =
    document.body.getBoundingClientRect().height -
    canvas.getBoundingClientRect().height;
  const available = Math.max(100, window.innerHeight - otherHeight - 4);
  const maxWidth = Math.max(100, document.body.clientWidth - 30);
  const width = Math.floor(
    Math.min(800, maxWidth, Math.max(100, ((available - 6) * 800) / 450 + 6)),
  );
  document.body.style.setProperty("--play-width", width + "px");
}
window.addEventListener("resize", () => fitDesktopCanvas());
function displayGame(show) {
  document.body.classList.toggle("desktop-playing", show);
  if (!show) document.body.style.removeProperty("--play-width");
  else requestAnimationFrame(fitDesktopCanvas);
  panel.classList.remove("retro-menu");
  objectiveHud.hidden = !show;
  gameInfo.hidden = !show;
  recordMeter.hidden = !show;
  canvas.hidden = !show;
  nastyContainer.hidden = !show;
  if (controlHint) controlHint.hidden = !show;
  panel.hidden = show;
}
function updateHUD() {
  updateObjectiveHUD();
  scoreDisplay.textContent = fmt(score);
  livesDisplay.textContent = lives;
  timerDisplay.textContent = "×" + comboMultiplier().toFixed(1);
  timerDisplay.style.color = streak >= 5 ? "#94e37a" : "#f5d061";
  bestDisplay.textContent = fmt(best());
  recordText.textContent =
    best() === 0
      ? "SET YOUR FIRST RECORD"
      : score > best()
        ? "NEW PERSONAL BEST!"
        : score === best()
          ? "PERSONAL BEST MATCHED"
          : fmt(best() - score) + " TO BEAT YOUR BEST";
  recordBar.style.width =
    (best() ? Math.min(100, (score / best()) * 100) : 0) + "%";
  const charge = (nastyCharge / 8) * 100;
  nastyBar.style.width = charge + "%";
  nastyBar.style.background = charge === 100 ? "#94e37a" : "#f5d061";
  nastyStatus.textContent =
    charge === 100 ? "READY TO GET NASTY" : "CHARGING " + nastyCharge + "/8";
  checkAchievements();
}
function stop() {
  stopMusic();
  running = false;
  loopToken++;
  keys = {};
  moveTarget = null;
  fieldPointer = null;
  save();
}

// Render the existing artwork into static menu covers, without changing the run state.
function makeRetroCover(n) {
  const cover = document.createElement("canvas");
  cover.width = 580;
  cover.height = 450;
  cover.className = "retro-cover";
  cover.setAttribute("aria-hidden", "true");
  const previous = {
    level,
    x: player.x,
    y: player.y,
    facing,
    walking,
    nastyTime,
  };
  try {
    level = n;
    player.x = 370;
    player.y = 370;
    facing = 1;
    walking = false;
    nastyTime = 0;
    ctx.save();
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, 800, 450);
      drawBackground();
      ctx.translate(400, 105);
      ctx.scale(4, 4);
      ctx.translate(-400, -370);
      drawPlayer();
    } finally {
      ctx.restore();
    }
    const c = cover.getContext("2d");
    c.imageSmoothingEnabled = false;
    c.drawImage(canvas, 110, 0, 580, 450, 0, 0, 580, 450);
  } finally {
    level = previous.level;
    player.x = previous.x;
    player.y = previous.y;
    facing = previous.facing;
    walking = previous.walking;
    nastyTime = previous.nastyTime;
  }
  return cover;
}
function showMenu() {
  stop();
  canResumeGame = false;
  screen = "menu";
  syncMusic();
  displayGame(false);
  levelTitle.textContent = "";
  actions.replaceChildren();
  panel.replaceChildren();
  panel.classList.add("retro-menu");
  const title = document.createElement("h2");
  title.textContent = "SELECT YOUR GAME";
  panel.append(title);
  const grid = document.createElement("div");
  grid.className = "retro-grid";
  for (let n = 1; n <= 2; n++) {
    const card = document.createElement("section");
    card.className = "retro-card " + (n === 2 ? "dj" : "quiz");
    card.append(makeRetroCover(n));
    const info = document.createElement("div");
    info.className = "retro-info";
    const heading = document.createElement("h3");
    heading.textContent = names[n];
    info.append(heading);
    const play = button(info, "PLAY", () => {
      level = n;
      startGame();
    });
    play.className = "retro-play";
    play.removeAttribute("style");
    play.setAttribute("aria-label", "Play " + names[n]);
    const help = button(
      info,
      "How to play",
      () => {
        level = n;
        showRules();
      },
      true,
    );
    help.className = "retro-help";
    help.removeAttribute("style");
    help.setAttribute("aria-label", "How to play " + names[n]);
    card.append(info);
    grid.append(card);
  }
  panel.append(grid);
  const utilityRow = document.createElement("div");
  utilityRow.className = "retro-utilities";
  const hs = button(utilityRow, "HIGH SCORES", showScores, true);
  hs.className = "utility-btn";
  hs.removeAttribute("style");
  const ach = button(utilityRow, "ACHIEVEMENTS", showAchievements, true);
  ach.className = "utility-btn";
  ach.removeAttribute("style");
  panel.append(utilityRow);
  const msg = document.createElement("div");
  msg.className = "retro-menu-footer";
  msg.innerHTML =
    "<strong>Специјално за Добренце!</strong><div>Две игри, една легенда.</div>";
  panel.append(msg);
  if (!storageOK) {
    const p = document.createElement("p");
    p.textContent =
      "Local storage unavailable: records last only for this session.";
    panel.append(p);
  }
  placeMenuAudio();
}
function showRules() {
  const fromGame = running || canResumeGame;
  if (running) pauseLoop();
  else if (!fromGame) stop();
  canResumeGame = fromGame;
  screen = "rules";
  syncMusic();
  displayGame(false);
  levelTitle.textContent = names[level];
  actions.replaceChildren();
  const objective =
    level === 1
      ? "<p><strong>ROUND:</strong> Catch all 4 positive items in any order for <strong>+500</strong>.</p>"
      : "<p><strong>SET:</strong> Catch the highlighted next item to build the set. Finish all 4 for <strong>+750</strong>.</p>";
  const rules =
    level === 1
      ? '<p><strong>COLLECT:</strong> 🍺 +50 · 🍸 +50 · 📝 +100 · 🎤 +250</p><p style="color:#ff7777"><strong>AVOID:</strong> 📱 ❌ 👎 🥱 = -1 life</p>'
      : '<p><strong>COLLECT:</strong> 💿 +50 · 🎵 +50 · 🎧 +100 · ⚡ +250</p><p style="color:#ff7777"><strong>AVOID:</strong> 🕓 🔇 🥱 ❌ = -1 life</p>';
  panel.innerHTML =
    "<h2>HOW TO PLAY</h2>" +
    "<p><strong>GOAL:</strong> Score as much as possible before you lose 3 lives.</p>" +
    rules +
    objective +
    "<p><strong>LIFE BONUS:</strong> Every 3 " +
    (level === 1 ? "rounds" : "sets") +
    " = +1 life (up to 3).</p>" +
    "<p><strong>COMBO:</strong> Every 5 scoring catches increases your multiplier, up to ×3. Lose a life = combo resets.</p>" +
    "<p><strong>NASTY:</strong> Catch 8 scoring items to charge NASTY. Press SPACE or tap NASTY when full to clear red hazards and earn +100. Repeat to recharge.</p>" +
    "<p><strong>MOVE:</strong> ← → or tap/drag inside the playing field &nbsp; <strong>PAUSE:</strong> P / ESC or PAUSE button</p>";
  if (canResumeGame) {
    button(panel, "RESUME GAME", resumeGame);
    button(
      panel,
      "MAIN MENU",
      () => {
        if (confirm("Leave this run? Its score will not be recorded."))
          showMenu();
      },
      true,
    );
  } else {
    button(panel, "PLAY", startGame);
    button(panel, "MAIN MENU", showMenu, true);
  }
}
function playingActions() {
  actions.replaceChildren();
  button(actions, "PAUSE", showPauseMenu, true);
  button(actions, "HOW TO PLAY", showRules, true);
  button(
    actions,
    "MAIN MENU",
    () => {
      if (confirm("Leave this run? Its score will not be recorded."))
        showMenu();
    },
    true,
  );
}
function startGame() {
  stop();
  canResumeGame = false;
  screen = "playing";
  running = true;
  syncMusic(true);
  data.seen[level] = true;
  score = 0;
  lives = 3;
  objects = [];
  keys = {};
  popups = [];
  speechText = "";
  speechUntil = 0;
  speechPriority = 0;
  goodObjectsCollected = 0;
  lastGoodDialogue = "";
  player.x = 370;
  player.y = 370;
  facing = 1;
  walking = false;
  walkFrame = 0;
  elapsedPlay = 0;
  streak = 0;
  bestStreak = 0;
  lightningCount = 0;
  completedRounds = 0;
  quizCollected.clear();
  resetObjective();
  objectiveSignature = "";
  damageUntil = 0;
  lastLifeScore = null;
  spawnClock = 0;
  lastTime = 0;
  lastNasty = -Infinity;
  nastyCharge = 0;
  nastyTime = 0;
  reason = "";
  spawnBag = [];
  nextSpawnIn = 0.6;
  levelTitle.textContent = names[level];
  displayGame(true);
  playingActions();
  if (controlHint)
    controlHint.textContent = touchQuery.matches
      ? "Tap or drag in the field, or hold arrows · Tap NASTY when charged"
      : "← → Move | SPACE: Nasty Power | P / ESC: Pause";
  updateHUD();
  fitDesktopCanvas();
  render(performance.now());
  const token = loopToken;
  requestAnimationFrame((t) => frame(t, token));
}
function endAttempt() {
  stopMusic(true);
  canResumeGame = false;
  screen = "result";
  checkAchievements();
  data.played[level] = true;
  const old = best();
  const qualifies =
    data.boards[level].length < 5 || score > data.boards[level].at(-1).score;
  let entry = null;
  if (qualifies) {
    entry = {
      score,
      streak: bestStreak,
      seconds: Math.floor(elapsedPlay),
      initials: data.initials || "---",
    };
    data.boards[level].push(entry);
    data.boards[level].sort((a, b) => b.score - a.score);
    data.boards[level] = data.boards[level].slice(0, 5);
  }
  save();
  displayGame(false);
  actions.replaceChildren();
  panel.innerHTML =
    '<h2 style="color:#ff5555">' +
    reason +
    "</h2>" +
    '<h2 style="color:#94e37a">' +
    (score > old ? "NEW PERSONAL BEST!" : "FINAL SCORE") +
    '</h2><div style="font-size:44px;font-weight:bold">' +
    fmt(score) +
    "</div><p>PREVIOUS BEST: " +
    fmt(old) +
    " · BEST STREAK: " +
    bestStreak +
    " · SURVIVED: " +
    duration(elapsedPlay) +
    "</p><p>" +
    (level === 1 ? "QUIZ ROUNDS" : "DJ SETS") +
    " COMPLETED: " +
    completedRounds +
    "</p>";
  if (entry) {
    const label = document.createElement("label");
    label.textContent = "TOP FIVE — INITIALS: ";
    const input = document.createElement("input");
    input.maxLength = 3;
    input.value = data.initials || "";
    input.placeholder = "AAA";
    input.style.cssText =
      "width:80px;font:inherit;text-transform:uppercase;padding:8px";
    input.addEventListener("input", () => {
      entry.initials =
        input.value
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, "")
          .slice(0, 3) || "---";
      data.initials = entry.initials === "---" ? "" : entry.initials;
      save();
    });
    label.append(input);
    panel.append(label, document.createElement("br"));
  }
  button(panel, "PLAY AGAIN", startGame);
  button(panel, "MAIN MENU", showMenu, true);
  button(panel, "RULES", showRules, true);
  button(panel, "HIGH SCORES", showScores, true);
  if (score > old) playSound("win");
}
function showScores() {
  stop();
  canResumeGame = false;
  screen = "scores";
  syncMusic();
  displayGame(false);
  levelTitle.textContent = "HALL OF NASTY";
  actions.replaceChildren();
  panel.replaceChildren();
  for (let n = 1; n <= 2; n++) {
    const h = document.createElement("h2");
    h.textContent = names[n];
    panel.append(h);
    const table = document.createElement("table");
    table.innerHTML =
      "<tr><th>#</th><th>INITIALS</th><th>SCORE</th><th>STREAK</th><th>TIME</th></tr>";
    for (let i = 0; i < 5; i++) {
      const e = data.boards[n][i];
      const tr = document.createElement("tr");
      for (const v of [
        i + 1,
        e?.initials || "—",
        e ? fmt(e.score) : "—",
        e?.streak ?? "—",
        e ? duration(e.seconds) : "—",
      ]) {
        const td = document.createElement("td");
        td.textContent = v;
        tr.append(td);
      }
      table.append(tr);
    }
    panel.append(table);
  }
  button(panel, "MAIN MENU", showMenu);
}
function showAchievements() {
  stop();
  canResumeGame = false;
  screen = "achievements";
  syncMusic();
  displayGame(false);
  levelTitle.textContent = "ACHIEVEMENTS";
  actions.replaceChildren();
  panel.replaceChildren();
  for (const [id, [name, description]] of Object.entries(achievementDefs)) {
    const p = document.createElement("p");
    p.style.color = data.achievements[id] ? "#94e37a" : "#c7ada0";
    p.textContent =
      (data.achievements[id] ? "✓ " : "🔒 ") +
      name +
      " — " +
      (id === "secret" && data.achievements[id]
        ? "Score 3,000 in Quiz with a 10-item streak and all lives."
        : description);
    panel.append(p);
  }
  button(panel, "MAIN MENU", showMenu);
}

document.addEventListener("keydown", (e) => {
  if (e.target?.tagName === "INPUT") return;
  if (running && (e.code === "KeyP" || e.code === "Escape") && !e.repeat) {
    e.preventDefault();
    showPauseMenu();
    return;
  }
  if (
    screen === "pause" &&
    (e.code === "KeyP" || e.code === "Escape") &&
    !e.repeat
  ) {
    e.preventDefault();
    resumeGame();
    return;
  }
  if (running && ["ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
    e.preventDefault();
    keys[e.code] = true;
    if (e.code === "ArrowLeft" || e.code === "ArrowRight") moveTarget = null;
    if (!e.repeat && e.code === "Space") activateNasty();
  } else if (
    screen === "result" &&
    e.code === "Enter" &&
    !e.repeat &&
    e.target?.tagName !== "BUTTON"
  ) {
    e.preventDefault();
    startGame();
  }
});

document.addEventListener("keyup", (e) => {
  keys[e.code] = false;
});
window.addEventListener("blur", () => {
  keys = {};
  lastTime = 0;
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (running) showPauseMenu();
    stopMusic();
  } else syncMusic();
});
// Mobile controls: independent pointer IDs allow movement and NASTY together.
const touchQuery = matchMedia("(pointer: coarse), (any-pointer: coarse)");
const touchControls = document.createElement("div");
touchControls.id = "touchControls";
touchControls.hidden = true;
touchControls.innerHTML =
  '<button type="button" data-move="ArrowLeft" aria-label="Move left">←</button><button type="button" id="touchNasty" aria-label="Activate Nasty Power">NASTY!</button><button type="button" data-move="ArrowRight" aria-label="Move right">→</button>';
nastyContainer.after(touchControls);
const touchNasty = touchControls.querySelector("#touchNasty");
const heldPointers = new Map();
function clearTouch() {
  moveTarget = null;
  fieldPointer = null;
  heldPointers.clear();
  keys.ArrowLeft = false;
  keys.ArrowRight = false;
  touchControls
    .querySelectorAll("button")
    .forEach((b) => b.classList.remove("held"));
}
function syncTouch() {
  for (const b of touchControls.querySelectorAll("[data-move]")) {
    const held = [...heldPointers.values()].includes(b.dataset.move);
    keys[b.dataset.move] = held;
    b.classList.toggle("held", held);
  }
}
for (const b of touchControls.querySelectorAll("[data-move]")) {
  b.addEventListener("pointerdown", (e) => {
    if (!running) return;
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    moveTarget = null;
    heldPointers.set(e.pointerId, b.dataset.move);
    syncTouch();
  });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"])
    b.addEventListener(ev, (e) => {
      heldPointers.delete(e.pointerId);
      syncTouch();
    });
}
touchNasty.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  activateNasty();
});
touchNasty.addEventListener("click", (e) => {
  if (e.detail === 0) activateNasty();
});
// Tap or drag on the game canvas: convert screen pixels to the player's logical X coordinate.
function setMoveTarget(clientX) {
  const bounds = canvas.getBoundingClientRect(),
    css = getComputedStyle(canvas);
  const left = parseFloat(css.borderLeftWidth) || 0,
    right = parseFloat(css.borderRightWidth) || 0;
  const width = Math.max(1, bounds.width - left - right);
  const x =
    ((clientX - bounds.left - left) * canvas.width) / width - player.width / 2;
  moveTarget = Math.max(0, Math.min(canvas.width - player.width, x));
}
canvas.addEventListener("pointerdown", (e) => {
  if (
    !running ||
    (e.pointerType === "mouse" && e.button !== 0) ||
    fieldPointer !== null
  )
    return;
  e.preventDefault();
  fieldPointer = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  setMoveTarget(e.clientX);
});
canvas.addEventListener("pointermove", (e) => {
  if (running && fieldPointer === e.pointerId) {
    e.preventDefault();
    setMoveTarget(e.clientX);
  }
});
canvas.addEventListener("pointerup", (e) => {
  if (fieldPointer === e.pointerId) fieldPointer = null;
});
canvas.addEventListener("pointercancel", (e) => {
  if (fieldPointer === e.pointerId) {
    fieldPointer = null;
    moveTarget = null;
  }
});
canvas.addEventListener("lostpointercapture", (e) => {
  if (fieldPointer === e.pointerId) fieldPointer = null;
});
const mobileStyle = document.createElement("style");
mobileStyle.textContent = `
#gameCanvas{touch-action:none;user-select:none;-webkit-user-select:none}
#touchControls{display:grid;grid-template-columns:1fr 1.2fr 1fr;gap:6px;width:min(800px,100%);margin:0 auto;touch-action:none;user-select:none;-webkit-user-select:none}
#touchControls button{margin:0;padding:4px 8px;min-height:48px;border:1px solid #76502e;background:#392820;color:#f5d061;font-size:22px;touch-action:none;-webkit-tap-highlight-color:transparent}
#touchControls #touchNasty{font-size:14px;background:#29201c;color:#b8a18e}
#touchControls #touchNasty.ready{background:#94e37a;color:#151010;border-color:#94e37a}
#touchControls button.held{background:#f5d061;color:#151010}
`;
document.head.append(mobileStyle);
recordMeter.id = "recordMeter";
const originalDisplayGame = displayGame;
displayGame = function (show) {
  clearTouch();
  originalDisplayGame(show);
  touchControls.hidden = !(show && touchQuery.matches);
  if (show) requestAnimationFrame(() => fitDesktopCanvas());
  if (controlHint && show)
    controlHint.textContent = touchQuery.matches
      ? "Tap or drag in the field, or hold arrows · Tap NASTY when charged"
      : "← → Move | SPACE: Nasty Power | P / ESC: Pause";
};
const originalHUD = updateHUD;
updateHUD = function () {
  originalHUD();
  touchNasty.classList.toggle("ready", nastyCharge >= 8);
  touchNasty.setAttribute("aria-disabled", String(nastyCharge < 8));
};
const originalFit = fitDesktopCanvas;
fitDesktopCanvas = function () {
  if (!touchQuery.matches) {
    setPortraitHeight(WORLD_HEIGHT);
    originalFit();
    return;
  }
  if (!document.body.classList.contains("desktop-playing")) return;
  const body = document.body;
  const css = getComputedStyle(body);
  const viewport = window.visualViewport?.height || window.innerHeight;
  const innerWidth =
    body.clientWidth -
    parseFloat(css.paddingLeft) -
    parseFloat(css.paddingRight);
  const top =
    canvas.getBoundingClientRect().top - body.getBoundingClientRect().top;
  const portrait = matchMedia("(orientation: portrait)").matches;
  const landscapeCompact = !portrait && window.innerHeight <= 600;
  const bottom =
    (landscapeCompact
      ? 0
      : touchControls.getBoundingClientRect().height +
        parseFloat(css.rowGap || 0)) + parseFloat(css.paddingBottom);
  const available = viewport - top - bottom;
  // Reserve lateral thumb controls only in landscape; the original 16:9 artwork stays intact.
  const maxWidth = landscapeCompact
    ? Math.max(60, innerWidth - 120)
    : innerWidth;
  const width = Math.max(
    60,
    Math.floor(
      Math.min(
        800,
        maxWidth,
        portrait ? 800 : ((available - 4) * 800) / 450 + 4,
      ),
    ),
  );
  body.style.setProperty("--play-width", width + "px");
  setPortraitHeight(
    portrait
      ? Math.max(
          450,
          Math.floor(((available - 4) * 800) / Math.max(1, width - 4)),
        )
      : WORLD_HEIGHT,
  );
  body.style.setProperty("--field-top", top + "px");
  body.style.setProperty(
    "--field-height",
    canvas.getBoundingClientRect().height + "px",
  );
  if (screen === "pause" && !running) render(performance.now());
};
window.addEventListener("resize", () => {
  if (running) {
    touchControls.hidden = !touchQuery.matches;
    fitDesktopCanvas();
  }
});
window.visualViewport?.addEventListener("resize", () => {
  if (running) fitDesktopCanvas();
});
window.addEventListener("blur", clearTouch);
document.addEventListener("visibilitychange", clearTouch);
// Dedicated mobile interface: compact top HUD and thumb controls.
const mobilePause = document.createElement("button");
mobilePause.id = "mobilePause";
mobilePause.type = "button";
mobilePause.innerHTML = '<span aria-hidden="true" class="pause-bars"></span>';
mobilePause.setAttribute("aria-label", "Pause game");
mobilePause.hidden = true;
mobilePause.addEventListener("click", showPauseMenu);
levelTitle.after(mobilePause);
const pauseOverlay = document.createElement("div");
pauseOverlay.id = "mobilePauseOverlay";
pauseOverlay.hidden = true;
pauseOverlay.setAttribute("role", "dialog");
pauseOverlay.setAttribute("aria-modal", "true");
pauseOverlay.setAttribute("aria-label", "Game paused");
document.body.append(pauseOverlay);
function closeMobilePause() {
  pauseOverlay.hidden = true;
}
function showMobilePause() {
  clearTouch();
  pauseOverlay.replaceChildren();
  const card = document.createElement("section");
  card.className = "mobile-pause-card";
  card.style.setProperty("--pause-accent", level === 1 ? "#e98a43" : "#bc94ff");
  const h = document.createElement("h2");
  h.textContent = "PAUSED";
  card.append(h);
  const label = document.createElement("p");
  label.textContent = names[level];
  card.append(label);
  const resume = button(card, "RESUME GAME", resumeGame);
  button(card, "HOW TO PLAY", showRules, true);
  const musicButton = button(
    card,
    "MUSIC: " + (music ? "ON" : "OFF"),
    () => {
      music = !music;
      data.music = music;
      save();
      refreshAudio();
      syncMusic();
      musicButton.textContent = "MUSIC: " + (music ? "ON" : "OFF");
      musicButton.setAttribute("aria-pressed", String(music));
    },
    true,
  );
  musicButton.setAttribute("aria-pressed", String(music));
  button(
    card,
    "MAIN MENU",
    () => {
      if (confirm("Leave this run? Its score will not be recorded."))
        showMenu();
    },
    true,
  );
  pauseOverlay.append(card);
  pauseOverlay.hidden = false;
  resume.focus({ preventScroll: true });
}

const polish = document.createElement("style");
polish.textContent = `
@media(pointer:coarse),(any-pointer:coarse){
 body{padding:max(6px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(6px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left))}
 body>h1{font-size:clamp(19px,5vw,30px);letter-spacing:2px;margin:0}
 body>.subtitle{font-size:11px;margin:4px 0 8px}
 #arcadePanel.retro-menu{max-width:800px;margin:0 auto;padding:0}
 #arcadePanel.retro-menu>h2{margin:0 0 8px;font-size:13px}
 .retro-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 #arcadePanel .retro-cover{height:auto;aspect-ratio:580/450;object-fit:contain;max-height:none}
 #arcadePanel .retro-info{padding:8px 5px;gap:3px}
 #arcadePanel .retro-info h3{font-size:12px;min-height:2.4em;display:flex;align-items:center;justify-content:center;margin:0}
 #arcadePanel .retro-play{font-size:13px;min-height:44px;padding:5px}
 #arcadePanel .retro-help{font-size:12px;min-height:44px;padding:3px}
 #arcadePanel .utility-btn{min-height:44px;padding:7px 10px;font-size:11px}
 .retro-utilities{margin:8px 0;gap:6px}
 #arcadePanel .retro-menu-footer{font-size:12px;padding:8px 0 0}
 #arcadePanel .retro-menu-footer strong{font-size:16px}
 #arcadePanel:not(.retro-menu){max-width:100%;padding:12px}
 #arcadePanel:not(.retro-menu) button,#desktopControls button{min-height:44px}
 #arcadePanel table{font-size:11px}
 #arcadePanel td,#arcadePanel th{padding:8px 2px}
 body.desktop-playing{display:grid;grid-template-columns:minmax(0,1fr) 44px;align-items:center;align-content:start;justify-items:center;gap:5px;overflow:hidden;overscroll-behavior:none;padding:max(4px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(4px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left))}
 body.desktop-playing>h1,body.desktop-playing>#desktopControls,body.desktop-playing>p.instructions{display:none}
 body.desktop-playing>#levelTitle{grid-area:1/1/2/2;font-size:14px;margin:0;line-height:1.15}
 #mobilePause{grid-area:1/2/2/3;width:44px;height:44px;margin:0;padding:0;font-size:20px;border:1px solid #76502e;background:#392820;color:#f5d061}
 body.desktop-playing .game-info{grid-area:2/1/3/3;width:min(800px,100%);margin:0;font-size:18px;line-height:1;gap:2px}
 body.desktop-playing .stat-label{font-size:10px;margin-bottom:3px}
 body.desktop-playing #recordMeter{display:none}
 body.desktop-playing #desktopObjective{grid-area:3/1/4/3;width:min(800px,100%);margin:0!important;display:flex;flex-direction:column;gap:3px;align-items:center}
 body.desktop-playing #objectiveHeading,body.desktop-playing #objectiveHint{font-size:10px!important;margin:0!important}
 body.desktop-playing #objectiveSlots{gap:4px!important}
 body.desktop-playing #objectiveSlots>span{font-size:16px!important;padding:2px 5px!important;min-width:28px!important}
 body.desktop-playing .meter-container:not([hidden]):not(#recordMeter){grid-area:4/1/5/3;width:min(800px,100%);margin:0}
 body.desktop-playing .meter-label{font-size:10px;margin:0 0 2px}
 body.desktop-playing .meter-track{height:5px}
 body.desktop-playing #gameCanvas{grid-area:5/1/6/3;width:var(--play-width,800px);max-width:100%;height:auto;aspect-ratio:auto;border-width:2px;margin:0}
 body.desktop-playing #touchControls{grid-area:6/1/7/3;width:var(--play-width,800px);max-width:100%;margin:0}
}
@media (orientation:portrait) and (pointer:coarse), (orientation:portrait) and (any-pointer:coarse){
 body:not(.desktop-playing){min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:radial-gradient(ellipse at 50% 40%,#211714 0%,#100d0d 70%)}
 body:not(.desktop-playing)>h1{font-size:clamp(22px,6vw,32px);line-height:1.1}
 body:not(.desktop-playing)>.subtitle{margin:0 0 8px;font-size:12px}
 body:not(.desktop-playing)>#levelTitle{margin:0}
 #arcadePanel{width:100%}
 #arcadePanel.retro-menu{max-width:460px}
 #arcadePanel.retro-menu>h2{font-size:15px;margin-bottom:12px}
 .retro-grid{grid-template-columns:1fr;gap:12px}
 #arcadePanel .retro-card{display:grid;grid-template-columns:1fr 1fr;align-items:stretch;height:clamp(125px,22dvh,200px)}
 #arcadePanel .retro-cover{height:100%;min-height:0;width:100%;object-fit:cover;border:0;border-right:1px solid var(--accent)}
 #arcadePanel .retro-info{justify-content:center;padding:10px;gap:3px}
 #arcadePanel .retro-info h3{font-size:14px;min-height:0;margin-bottom:4px}
 #arcadePanel .retro-play{font-size:15px}
 .retro-utilities{margin:14px 0;gap:8px}
 #arcadePanel .retro-menu-footer{padding-top:12px;font-size:13px}
 #arcadePanel .retro-menu-footer strong{font-size:18px}
 body.desktop-playing{min-height:100dvh;align-content:start}
}
@media (orientation:landscape) and (max-height:600px) and (pointer:coarse), (orientation:landscape) and (max-height:600px) and (any-pointer:coarse){
 body.desktop-playing{grid-template-columns:minmax(105px,1fr) minmax(0,2.5fr) 44px;gap:3px}
 body.desktop-playing>#levelTitle{grid-area:1/1/2/2;font-size:12px}
 body.desktop-playing .game-info{grid-area:1/2/2/3;font-size:16px}
 body.desktop-playing .stat-label{font-size:9px;margin-bottom:2px}
 #mobilePause{grid-area:1/3/2/4}
 body.desktop-playing #desktopObjective{grid-area:2/1/3/4;flex-direction:row;justify-content:center;gap:8px}
 body.desktop-playing #objectiveHeading,body.desktop-playing #objectiveHint{font-size:9px!important}
 body.desktop-playing #objectiveSlots>span{font-size:14px!important;padding:1px 4px!important;min-width:24px!important}
 body.desktop-playing .meter-container:not([hidden]):not(#recordMeter){grid-area:3/1/4/4}
 body.desktop-playing #gameCanvas{grid-area:4/1/5/4}
 body.desktop-playing #touchControls{grid-area:5/1/6/4}
 body.desktop-playing #touchControls button{min-height:44px}
 body>h1{font-size:20px;margin:0}
 body>.subtitle{margin:1px 0 4px}
 #arcadePanel.retro-menu>h2{margin-bottom:5px}
 #arcadePanel .retro-cover{height:clamp(65px,29dvh,160px);aspect-ratio:auto;object-fit:cover}
 #arcadePanel .retro-info{padding:3px 7px;gap:0}
 #arcadePanel .retro-info h3{min-height:0;font-size:12px}
 #arcadePanel .retro-play,#arcadePanel .retro-help{min-height:44px}
 #arcadePanel .retro-card{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center}
 #arcadePanel .retro-cover{border:0;border-right:1px solid var(--accent)}
 .retro-utilities{margin:4px 0}
 #arcadePanel .retro-menu-footer{padding-top:4px}
}

/* Approved mobile layouts; desktop selectors remain untouched. */
.pause-bars{display:inline-block;width:16px;height:20px;border-left:5px solid currentColor;border-right:5px solid currentColor;vertical-align:middle}
#mobilePauseOverlay{position:fixed;inset:0;z-index:1000;background:rgba(7,5,5,.74);display:grid;place-items:center;padding:12px;overflow:auto;overscroll-behavior:contain}
.mobile-pause-card{width:min(350px,100%);max-height:100%;overflow:auto;background:#1b1413;border:1px solid var(--pause-accent);border-radius:9px;padding:16px 20px;display:flex;flex-direction:column;gap:10px}
.mobile-pause-card h2{font-size:24px;color:#f5d061;margin:0;letter-spacing:1px}
.mobile-pause-card p{font-size:13px;color:var(--pause-accent);margin:0 0 5px;font-weight:bold}
.mobile-pause-card button{width:100%;min-height:48px;margin:0!important;padding:8px!important;font-size:13px!important;border-radius:4px}
@media(pointer:coarse),(any-pointer:coarse){
 body{background:linear-gradient(125deg,#1b1413,#100d0d 60%,#16101a)}
 body.desktop-playing{position:relative;padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right))}
 #arcadePanel.retro-menu{border:0!important;background:transparent!important;padding:0!important;box-shadow:none}
 #arcadePanel .retro-card{border-radius:7px}
 #arcadePanel .retro-play,#arcadePanel .retro-help,#arcadePanel .utility-btn,#desktopControls button{min-height:48px!important}
 #mobilePause{width:48px;height:48px;grid-column:2; border-radius:5px}
 body.desktop-playing>#levelTitle{justify-self:start;text-align:left;font-size:16px}
 body.desktop-playing{grid-template-columns:minmax(0,1fr) 48px}
 body.desktop-playing #gameCanvas{border-color:#e98a43;border-radius:3px}
 body.desktop-playing[data-mode="2"] #gameCanvas{border-color:#bc94ff}
 body.desktop-playing[data-mode="2"]>#levelTitle{color:#bc94ff}
 #touchControls{gap:8px}
 #touchControls button{border-radius:5px}
 body.desktop-playing .game-info{font-size:19px}
}
@media (orientation:portrait) and (pointer:coarse),(orientation:portrait) and (any-pointer:coarse){
 body:has(.retro-menu:not([hidden])){padding:12px;justify-content:space-evenly;gap:10px}
 body:has(.retro-menu:not([hidden]))>h1{max-width:330px;font-size:30px;letter-spacing:1px}
 #arcadePanel .retro-card{grid-template-columns:46% 54%;height:clamp(140px,23dvh,202px)}
 #arcadePanel .retro-info h3{font-size:16px;line-height:1.15}
 #arcadePanel .retro-cover{object-fit:cover}
 #arcadePanel .retro-menu-footer{padding-top:16px;border-top:0}
 body.desktop-playing #desktopObjective{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px;justify-items:start}
 body.desktop-playing #objectiveHeading{grid-area:1/1/2/2;text-align:left}
 body.desktop-playing #objectiveSlots{grid-area:1/2/2/3}
 body.desktop-playing #objectiveHint{grid-area:2/1/3/3;text-align:left}
 body.desktop-playing #touchControls button{min-height:54px}
}
@media (orientation:landscape) and (max-height:600px) and (pointer:coarse),(orientation:landscape) and (max-height:600px) and (any-pointer:coarse){
 body.desktop-playing{grid-template-columns:minmax(105px,1fr) minmax(0,2.5fr) 48px;gap:4px}
 body.desktop-playing>#levelTitle{font-size:13px}
 body.desktop-playing .game-info{font-size:18px}
 body.desktop-playing #desktopObjective{justify-content:space-between;gap:8px}
 body.desktop-playing #objectiveSlots{margin-right:auto}
 body.desktop-playing #touchControls{display:block;position:absolute;grid-area:auto!important;inset:0;width:auto;max-width:none;pointer-events:none;margin:0;z-index:2}
 body.desktop-playing #touchControls button{position:absolute;pointer-events:auto;width:clamp(48px,calc((100% - var(--play-width))/2 - 18px),76px);height:clamp(48px,17dvh,68px);min-height:48px;top:calc(var(--field-top) + var(--field-height)/2);transform:translateY(-50%);font-size:27px}
 body.desktop-playing #touchControls [data-move="ArrowLeft"]{right:calc(50% + var(--play-width)/2 + 8px)}
 body.desktop-playing #touchControls [data-move="ArrowRight"]{left:calc(50% + var(--play-width)/2 + 8px)}
 body.desktop-playing #touchControls #touchNasty{top:auto;bottom:calc(100% - var(--field-top) - var(--field-height) + 3px);transform:none;left:calc(50% + var(--play-width)/2 + 8px);width:clamp(48px,calc((100% - var(--play-width))/2 - 20px),172px);font-size:12px}
 body>h1{font-size:24px}
 #arcadePanel .retro-card{grid-template-columns:46% 54%;height:clamp(116px,43dvh,170px)}
 #arcadePanel .retro-cover{height:100%;min-height:0;object-fit:cover}
 #arcadePanel .retro-info h3{font-size:14px}
 #arcadePanel .retro-info{gap:2px}
 #arcadePanel .retro-menu-footer{border:0}
 body:has(.retro-menu:not([hidden])) #desktopControls{position:relative;margin:0 auto}
 body:has(.retro-menu:not([hidden])) #desktopControls:not(:has(button)){display:none}
 .retro-utilities #audioControls{margin:0!important;display:flex;justify-content:center}
 .retro-utilities #audioControls button{min-height:48px;margin:0!important;padding:7px 10px!important;font-size:11px!important;border-radius:4px}
 .retro-utilities{position:relative}
 @media(min-width:760px){.retro-utilities #audioControls{position:absolute;right:0}}
 .mobile-pause-card{gap:6px;padding:10px 20px}
 .mobile-pause-card h2{font-size:22px}
 .mobile-pause-card p{margin:0 0 2px}
 .mobile-pause-card button{min-height:48px}
}
`;
document.head.append(polish);
function placeMenuAudio() {
  const row = panel.querySelector(".retro-utilities");
  const wideMenu =
    screen === "menu" &&
    row &&
    touchQuery.matches &&
    matchMedia("(orientation:landscape) and (max-height:600px)").matches;
  const target = wideMenu ? row : desktopControls;
  if (audioControls.parentElement !== target) target.append(audioControls);
}
const mobileDisplay = displayGame;
displayGame = function (show) {
  if (audioControls.parentElement !== desktopControls)
    desktopControls.append(audioControls);
  closeMobilePause();
  if (!show) setPortraitHeight(WORLD_HEIGHT);
  mobileDisplay(show);
  mobilePause.hidden = !(show && touchQuery.matches);
  if (show) {
    document.body.dataset.mode = String(level);
    fitDesktopCanvas();
  }
};
window.addEventListener("resize", () => {
  placeMenuAudio();
  mobilePause.hidden = !(
    document.body.classList.contains("desktop-playing") && touchQuery.matches
  );
  if (document.body.classList.contains("desktop-playing")) fitDesktopCanvas();
});
refreshAudio();
showMenu();
syncMusic();
