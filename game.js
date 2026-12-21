/**
 * KABOOM! — Modern Atari 2600 Remake
 * Authentic 8-group wave progression, Mad Bomber AI & expressions,
 * water-sloshing buckets, sizzling bombs, chain-reaction explosions,
 * Difficulty A/B switch, 1,000-pt extra buckets, 3,000-pt Bucket Brigade,
 * and 10,000-pt shocked Mad Bomber easter egg.
 */

const CANVAS_W = 960;
const CANVAS_H = 640;

const SKY_H = 148;
const LEDGE_Y = 148;
const GROUND_Y = 602;
const PLAY_LEFT = 54;
const PLAY_RIGHT = CANVAS_W - 54;

// Authentic Atari 2600 Kaboom! 8-Group Progression Table
const WAVE_CONFIG = [
  { group: 1, bombs: 10,  pts: 1, bomberSpeed: 195, dropInterval: 0.72, fallSpeed: 230, turnChance: 0.9 },
  { group: 2, bombs: 20,  pts: 2, bomberSpeed: 255, dropInterval: 0.56, fallSpeed: 270, turnChance: 1.2 },
  { group: 3, bombs: 30,  pts: 3, bomberSpeed: 325, dropInterval: 0.45, fallSpeed: 310, turnChance: 1.5 },
  { group: 4, bombs: 40,  pts: 4, bomberSpeed: 395, dropInterval: 0.37, fallSpeed: 350, turnChance: 1.8 },
  { group: 5, bombs: 50,  pts: 5, bomberSpeed: 465, dropInterval: 0.31, fallSpeed: 390, turnChance: 2.1 },
  { group: 6, bombs: 75,  pts: 6, bomberSpeed: 530, dropInterval: 0.255, fallSpeed: 430, turnChance: 2.5 },
  { group: 7, bombs: 100, pts: 7, bomberSpeed: 600, dropInterval: 0.21, fallSpeed: 470, turnChance: 2.9 },
  { group: 8, bombs: 150, pts: 8, bomberSpeed: 680, dropInterval: 0.175, fallSpeed: 515, turnChance: 3.3 },
];

class KaboomGame {
  constructor() {
    this.canvas = document.getElementById("game-canvas");
    this.ctx = this.canvas.getContext("2d");
    this.canvasFrame = document.getElementById("canvas-frame");

    // HUD & UI elements
    this.elScore = document.getElementById("hud-score");
    this.elHigh = document.getElementById("hud-high");
    this.elWave = document.getElementById("hud-wave");
    this.elBuckets = document.getElementById("hud-buckets");
    this.elOverlay = document.getElementById("game-overlay");
    this.elOverlayBadge = document.getElementById("overlay-badge");
    this.elOverlayTitle = document.getElementById("overlay-title");
    this.elOverlayDesc = document.getElementById("overlay-desc");
    this.elOverlayStats = document.getElementById("overlay-stats");
    this.elFinalScore = document.getElementById("final-score");
    this.elFinalCaught = document.getElementById("final-caught");
    this.elFinalWave = document.getElementById("final-wave");
    this.elBtnStart = document.getElementById("btn-start");
    this.elBtnAction = document.getElementById("btn-action");
    this.elToasts = document.getElementById("toast-container");

    // Audio & Input
    this.audio = new window.KaboomAudio();
    this.input = new window.KaboomInput(this.canvas, {
      onAction: () => this.handleActionButton(),
      onPause: () => this.togglePause(),
      onMuteToggle: () => this.toggleMute(),
      onUnlockAudio: () => this.audio.unlock(),
      onCanvasClick: () => {
        if (this.state === "ready") this.launchWave();
      },
    });

    // Game state: "title" | "ready" | "playing" | "exploding" | "paused" | "gameover"
    this.state = "title";
    this.prevStateBeforePause = "playing";

    this.score = 0;
    this.highScore = parseInt(localStorage.getItem("kaboom_high_score") || "0", 10) || 0;
    this.nextBonusBucketScore = 1000;
    this.awardedBrigade = false;
    this.awardedShock = false;
    this.totalCaught = 0;
    this.maxWaveReached = 1;
    this.streak = 0;

    this.bucketsCount = 3;
    this.proMode = false; // Atari Difficulty A = half-width buckets

    this.waveIndex = 0; // 0..7
    this.bombsRemainingInWave = WAVE_CONFIG[0].bombs;
    this.bombsDroppedInWave = 0;
    this.dropTimer = 0;

    // Bucket entity
    this.bucketNorm = 0.5;
    this.bucketX = CANVAS_W / 2;
    this.bucketPrevX = CANVAS_W / 2;
    this.bucketVelX = 0;
    this.waterSlosh = 0;
    this.bucketBounce = [0, 0, 0];

    // Mad Bomber entity
    this.bomber = {
      x: CANVAS_W / 2,
      dir: 1,
      turnCooldown: 0.4,
      animTime: 0,
      throwAnim: 0,
      expression: "frown", // "frown" | "smile" | "shocked"
    };

    // Active entities
    this.bombs = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];

    // Chain-reaction explosion state
    this.explosionQueue = [];
    this.explosionTimer = 0;
    this.explosionFinishTimer = 0;
    this.screenFlash = 0;
    this.shakeTime = 0;
    this.shakeIntensity = 0;

    // Static background scenery (stars, city skyline)
    this.stars = this._generateStars();
    this.buildings = this._generateSkyline();
    this.clouds = [
      { x: 140, y: 42, w: 120, speed: 6 },
      { x: 520, y: 28, w: 150, speed: 4.5 },
      { x: 820, y: 54, w: 100, speed: 7.5 },
    ];

    this.time = 0;
    this.lastFrameTime = performance.now();

    this._bindUI();
    this._updateHUD();
    this._loop(performance.now());
  }

  _generateStars() {
    const stars = [];
    for (let i = 0; i < 48; i++) {
      stars.push({
        x: Math.random() * CANVAS_W,
        y: Math.random() * (SKY_H - 36),
        r: 0.8 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
      });
    }
    return stars;
  }

  _generateSkyline() {
    // Inspired by the iconic stepped gray cityscape in kaboom.jpeg, elevated with lit windows
    const layout = [
      { x: 0,   w: 62, h: 72 },
      { x: 58,  w: 44, h: 104 },
      { x: 98,  w: 68, h: 58 },
      { x: 162, w: 54, h: 92 },
      { x: 212, w: 74, h: 66 },
      { x: 282, w: 62, h: 110 },
      { x: 340, w: 80, h: 78 },
      { x: 416, w: 64, h: 98 },
      { x: 476, w: 52, h: 62 },
      { x: 524, w: 72, h: 114 },
      { x: 592, w: 66, h: 54 },
      { x: 654, w: 58, h: 86 },
      { x: 708, w: 76, h: 102 },
      { x: 780, w: 60, h: 68 },
      { x: 836, w: 66, h: 96 },
      { x: 898, w: 64, h: 74 },
    ];

    return layout.map((b, idx) => {
      const windows = [];
      const cols = Math.floor((b.w - 14) / 12);
      const rows = Math.floor((b.h - 18) / 14);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          // Deterministic pleasant window pattern
          const lit = ((idx * 17 + r * 7 + c * 13) % 5) < 2;
          windows.push({
            x: b.x + 8 + c * 12,
            y: LEDGE_Y - b.h + 10 + r * 14,
            lit,
            warm: ((r + c + idx) % 3) !== 0,
          });
        }
      }
      return { ...b, shade: idx % 2 === 0 ? "#24314a" : "#1c263b", windows };
    });
  }

  _bindUI() {
    this.elBtnStart.addEventListener("click", () => {
      this.audio.unlock();
      if (this.state === "paused") {
        this.togglePause();
      } else {
        this.startNewGame();
      }
    });

    // Difficulty Switch
    const btnDiff = document.getElementById("btn-difficulty");
    const diffLabel = document.getElementById("diff-label");
    btnDiff?.addEventListener("click", () => {
      this.audio.unlock();
      this.proMode = !this.proMode;
      btnDiff.classList.toggle("pro-mode", this.proMode);
      if (diffLabel) diffLabel.textContent = this.proMode ? "PRO (NARROW)" : "NORMAL";
      this._showToast(this.proMode ? "PRO MODE: NARROW BUCKETS" : "NORMAL MODE: STANDARD BUCKETS");
    });

    // Mute button
    document.getElementById("btn-mute")?.addEventListener("click", () => {
      this.audio.unlock();
      this.toggleMute();
    });

    // Pause button
    document.getElementById("btn-pause")?.addEventListener("click", () => {
      this.audio.unlock();
      this.togglePause();
    });

    // Bluetooth Modal
    const btModal = document.getElementById("bt-modal");
    const openBt = () => {
      this.audio.unlock();
      if (this.state === "playing") this.togglePause();
      btModal.classList.remove("hidden");
    };
    const closeBt = () => {
      btModal.classList.add("hidden");
    };

    document.getElementById("btn-bluetooth")?.addEventListener("click", openBt);
    document.getElementById("btn-open-bt-from-overlay")?.addEventListener("click", openBt);
    document.getElementById("btn-close-bt")?.addEventListener("click", closeBt);
    document.getElementById("btn-done-bt")?.addEventListener("click", closeBt);
    btModal?.addEventListener("click", (e) => {
      if (e.target === btModal) closeBt();
    });

    // Audio Volume Slider
    const volSlider = document.getElementById("audio-volume");
    const volVal = document.getElementById("vol-val");
    volSlider?.addEventListener("input", () => {
      const v = parseInt(volSlider.value, 10);
      if (volVal) volVal.textContent = `${v}%`;
      this.audio.setVolume(v / 100);
    });
  }

  toggleMute() {
    const next = !this.audio.muted;
    this.audio.setMuted(next);
    document.getElementById("icon-sound-on")?.classList.toggle("hidden", next);
    document.getElementById("icon-sound-off")?.classList.toggle("hidden", !next);
  }

  togglePause() {
    if (this.state === "playing" || this.state === "ready") {
      this.prevStateBeforePause = this.state;
      this.state = "paused";
      this.audio.setFuseIntensity(0);
      this.canvasFrame.classList.add("show-cursor");
      this._showOverlay({
        badge: "GAME PAUSED",
        title: "PAUSED",
        desc: "Take a breather. Your buckets are waiting.",
        btnText: "RESUME",
        showStats: false,
      });
    } else if (this.state === "paused") {
      this.state = this.prevStateBeforePause;
      this.canvasFrame.classList.remove("show-cursor");
      this.elOverlay.classList.add("hidden");
    }
  }

  handleActionButton() {
    this.audio.unlock();
    if (this.state === "title" || this.state === "gameover") {
      this.startNewGame();
    } else if (this.state === "paused") {
      this.togglePause();
    } else if (this.state === "ready") {
      this.launchWave();
    }
  }

  startNewGame() {
    this.score = 0;
    this.nextBonusBucketScore = 1000;
    this.awardedBrigade = false;
    this.awardedShock = false;
    this.totalCaught = 0;
    this.maxWaveReached = 1;
    this.streak = 0;
    this.bucketsCount = 3;
    this.waveIndex = 0;

    this.bombs = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.explosionQueue = [];

    this.bomber.x = CANVAS_W / 2;
    this.bomber.dir = Math.random() < 0.5 ? -1 : 1;
    this.bomber.expression = "frown";

    this.elOverlay.classList.add("hidden");
    this.canvasFrame.classList.remove("show-cursor");

    this._prepareWave(0);
    this.launchWave();
    this._updateHUD();
  }

  _prepareWave(waveIdx) {
    this.waveIndex = Math.max(0, Math.min(WAVE_CONFIG.length - 1, waveIdx));
    const cfg = WAVE_CONFIG[this.waveIndex];
    this.bombsRemainingInWave = cfg.bombs;
    this.bombsDroppedInWave = 0;
    this.dropTimer = 0.25;
    this.maxWaveReached = Math.max(this.maxWaveReached, cfg.group);
    this.bomber.expression = this.score >= 10000 ? "shocked" : "frown";
    this._updateHUD();
  }

  launchWave() {
    if (this.state === "ready" || this.state === "title" || this.state === "gameover") {
      this.state = "playing";
      this.bomber.expression = this.score >= 10000 ? "shocked" : "frown";
      if (this.elBtnAction) this.elBtnAction.textContent = "ACTIVE";
    }
  }

  _getBucketWidth() {
    return this.proMode ? 56 : 104;
  }

  _getBucketStackTopY(index) {
    // 3 buckets stacked vertically at the bottom (index 0 = bottom-most, 1 = middle, 2 = top-most)
    // Drawn from bottom up so when you lose a bucket, the top bucket disappears just like Atari Kaboom!
    const baseBottomY = GROUND_Y - 12;
    const spacing = 42;
    return baseBottomY - (index + 1) * spacing + 14;
  }

  _showToast(message) {
    if (!this.elToasts) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    this.elToasts.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  _showOverlay({ badge, title, desc, btnText, showStats }) {
    this.elOverlayBadge.textContent = badge;
    this.elOverlayTitle.textContent = title;
    this.elOverlayDesc.innerHTML = desc;
    this.elBtnStart.textContent = btnText;
    this.elOverlayStats.classList.toggle("hidden", !showStats);
    if (showStats) {
      this.elFinalScore.textContent = this.score.toLocaleString();
      this.elFinalCaught.textContent = this.totalCaught.toLocaleString();
      this.elFinalWave.textContent = String(this.maxWaveReached);
    }
    this.elOverlay.classList.remove("hidden");
  }

  _updateHUD() {
    if (this.elScore) this.elScore.textContent = this.score.toLocaleString();
    if (this.elHigh) this.elHigh.textContent = this.highScore.toLocaleString();
    if (this.elWave) this.elWave.textContent = String(WAVE_CONFIG[this.waveIndex].group);
    if (this.elBuckets) {
      const dots = this.elBuckets.querySelectorAll(".bucket-dot");
      dots.forEach((dot, idx) => {
        dot.classList.toggle("active", idx < this.bucketsCount);
      });
    }
    if (this.elBtnAction) {
      if (this.state === "ready") this.elBtnAction.textContent = "LAUNCH";
      else if (this.state === "playing") this.elBtnAction.textContent = "ACTIVE";
      else this.elBtnAction.textContent = "PLAY";
    }
  }

  _addScore(pts, x, y) {
    this.score = Math.min(999999, this.score + pts);
    if (this.score > this.highScore) {
      this.highScore = this.score;
      localStorage.setItem("kaboom_high_score", String(this.highScore));
    }

    this.floatingTexts.push({
      x,
      y,
      text: `+${pts}`,
      life: 0.7,
      maxLife: 0.7,
      color: "#fef08a",
    });

    // Extra bucket every 1,000 points
    while (this.score >= this.nextBonusBucketScore) {
      this.nextBonusBucketScore += 1000;
      if (this.bucketsCount < 3) {
        this.bucketsCount++;
        this.audio.playExtraBucket();
        this._showToast("EXTRA BUCKET EARNED!");
      }
    }

    // 3,000 pts Activision Bucket Brigade milestone
    if (!this.awardedBrigade && this.score >= 3000) {
      this.awardedBrigade = true;
      this.audio.playMilestone();
      this._showToast("BUCKET BRIGADE UNLOCKED! (3,000 PTS)");
    }

    // 10,000 pts Shocked Mad Bomber easter egg
    if (!this.awardedShock && this.score >= 10000) {
      this.awardedShock = true;
      this.bomber.expression = "shocked";
      this.audio.playMilestone();
      this._showToast("10,000 PTS! THE MAD BOMBER IS SHOCKED!");
    }

    this._updateHUD();
  }

  _spawnSplashParticles(x, y) {
    // Water droplets
    for (let i = 0; i < 16; i++) {
      const angle = -Math.PI * (0.15 + Math.random() * 0.7);
      const speed = 110 + Math.random() * 190;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 30,
        gravity: 540,
        r: 2.5 + Math.random() * 3.5,
        color: i % 3 === 0 ? "#e0f2fe" : "#38bdf8",
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        type: "water",
      });
    }
    // Steam puffs
    for (let i = 0; i < 7; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 24,
        y: y - 4,
        vx: (Math.random() - 0.5) * 45,
        vy: -50 - Math.random() * 65,
        gravity: -20,
        r: 6 + Math.random() * 8,
        color: "rgba(255,255,255,0.65)",
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        type: "steam",
      });
    }
  }

  _spawnExplosionParticles(x, y, scale = 1.0) {
    this.shockwaves.push({
      x,
      y,
      r: 8,
      maxR: 90 * scale,
      life: 0.38,
      maxLife: 0.38,
      color: "#fb923c",
    });

    const count = Math.round(32 * scale);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (60 + Math.random() * 280) * scale;
      const palette = ["#ffffff", "#fef08a", "#fb923c", "#ef4444", "#475569"];
      const color = palette[Math.floor(Math.random() * palette.length)];
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        gravity: 340,
        r: (3 + Math.random() * 7) * scale,
        color,
        life: 0.38 + Math.random() * 0.45,
        maxLife: 0.85,
        type: "fire",
      });
    }
  }

  _triggerMiss(missedBomb) {
    this.state = "exploding";
    this.streak = 0;
    this.audio.setFuseIntensity(0);
    this.bomber.expression = "smile";

    // Detonate missed bomb immediately
    this._spawnExplosionParticles(missedBomb.x, GROUND_Y - 10, 1.35);
    this.audio.playExplosion(true);
    this.input.rumble(0.85, 0.5, 260);
    this.screenFlash = 0.75;
    this.shakeTime = 0.48;
    this.shakeIntensity = 14;

    // Queue all remaining airborne bombs for classic Kaboom! chain reaction (bottom to top)
    this.explosionQueue = this.bombs
      .filter((b) => b !== missedBomb)
      .sort((a, b) => b.y - a.y);
    this.bombs = [];
    this.explosionTimer = 0.13;
    this.explosionFinishTimer = 0.75;
  }

  _update(dt) {
    this.time += dt;

    // Ambient clouds drift
    for (const c of this.clouds) {
      c.x += c.speed * dt;
      if (c.x - c.w > CANVAS_W + 40) c.x = -c.w - 40;
    }

    // Update buckets horizontal position via unified input manager (active in playing & ready & title)
    if (this.state !== "paused") {
      this.bucketNorm = this.input.update(dt, this.bucketNorm);
      const halfW = this._getBucketWidth() / 2;
      const minX = PLAY_LEFT + halfW;
      const maxX = PLAY_RIGHT - halfW;
      this.bucketPrevX = this.bucketX;
      this.bucketX = minX + this.bucketNorm * (maxX - minX);
      this.bucketVelX = (this.bucketX - this.bucketPrevX) / Math.max(0.001, dt);

      // Slosh physics for water inside buckets
      const targetSlosh = Math.max(-1, Math.min(1, -this.bucketVelX / 950));
      this.waterSlosh += (targetSlosh - this.waterSlosh) * Math.min(1, dt * 12);
    }

    // Decay bucket catch bounces
    for (let i = 0; i < 3; i++) {
      if (this.bucketBounce[i] > 0) {
        this.bucketBounce[i] = Math.max(0, this.bucketBounce[i] - dt * 5.5);
      }
    }

    // Decay screen flash & shake
    if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - dt * 2.2);
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);

    // Update particles, shockwaves, floating texts
    this._updateEffects(dt);

    if (this.state === "title") {
      // Gentle attract-mode pacing for the Mad Bomber on the title screen
      this.bomber.animTime += dt * 4;
      this.bomber.x += this.bomber.dir * 120 * dt;
      if (this.bomber.x < PLAY_LEFT + 36) {
        this.bomber.x = PLAY_LEFT + 36;
        this.bomber.dir = 1;
      } else if (this.bomber.x > PLAY_RIGHT - 36) {
        this.bomber.x = PLAY_RIGHT - 36;
        this.bomber.dir = -1;
      }
      return;
    }

    if (this.state === "ready") {
      this.bomber.animTime += dt * 2.5;
      return;
    }

    if (this.state === "exploding") {
      if (this.explosionQueue.length > 0) {
        this.explosionTimer -= dt;
        if (this.explosionTimer <= 0) {
          const b = this.explosionQueue.shift();
          this._spawnExplosionParticles(b.x, b.y, 1.0);
          this.audio.playExplosion(false);
          this.input.rumble(0.45, 0.3, 100);
          this.screenFlash = 0.35;
          this.shakeTime = 0.2;
          this.shakeIntensity = 8;
          this.explosionTimer = 0.11;
        }
      } else {
        this.explosionFinishTimer -= dt;
        if (this.explosionFinishTimer <= 0.48 && !this._laughedThisMiss) {
          this._laughedThisMiss = true;
          this.audio.playBomberLaugh();
        }
        if (this.explosionFinishTimer <= 0) {
          this._laughedThisMiss = false;
          this.bucketsCount--;
          if (this.bucketsCount <= 0) {
            this.state = "gameover";
            this.audio.playGameOver();
            this.canvasFrame.classList.add("show-cursor");
            this._updateHUD();
            this._showOverlay({
              badge: "KABOOM!",
              title: "GAME OVER",
              desc:
                this.score >= 3000
                  ? "Incredible run! You earned your place in the Activision Bucket Brigade!"
                  : "The Mad Bomber got away this time. Ready for a rematch?",
              btnText: "PLAY AGAIN",
              showStats: true,
            });
          } else {
            // Classic Atari Kaboom! drops you back 1 speed group when losing a bucket
            this._prepareWave(Math.max(0, this.waveIndex - 1));
            this.state = "ready";
            this._updateHUD();
          }
        }
      }
      return;
    }

    if (this.state !== "playing") return;

    // --- ACTIVE GAMEPLAY ---
    const cfg = WAVE_CONFIG[this.waveIndex];

    // 1. Update Mad Bomber pacing & erratic reversals
    this.bomber.animTime += dt * (cfg.bomberSpeed / 42);
    if (this.bomber.throwAnim > 0) {
      this.bomber.throwAnim = Math.max(0, this.bomber.throwAnim - dt * 5);
    }

    this.bomber.x += this.bomber.dir * cfg.bomberSpeed * dt;
    const bomberMinX = PLAY_LEFT + 34;
    const bomberMaxX = PLAY_RIGHT - 34;

    if (this.bomber.x <= bomberMinX) {
      this.bomber.x = bomberMinX;
      this.bomber.dir = 1;
      this.bomber.turnCooldown = 0.22;
    } else if (this.bomber.x >= bomberMaxX) {
      this.bomber.x = bomberMaxX;
      this.bomber.dir = -1;
      this.bomber.turnCooldown = 0.22;
    } else {
      this.bomber.turnCooldown -= dt;
      if (this.bomber.turnCooldown <= 0 && Math.random() < cfg.turnChance * dt) {
        this.bomber.dir *= -1;
        this.bomber.turnCooldown = 0.28 + Math.random() * 0.25;
      }
    }

    // 2. Drop bombs on cadence
    if (this.bombsRemainingInWave > 0) {
      this.dropTimer -= dt;
      if (this.dropTimer <= 0) {
        this.bombs.push({
          x: this.bomber.x,
          y: LEDGE_Y + 6,
          vy: cfg.fallSpeed,
          radius: 15,
          pts: cfg.pts,
          sparkPhase: Math.random() * Math.PI * 2,
        });
        this.bombsRemainingInWave--;
        this.bombsDroppedInWave++;
        this.bomber.throwAnim = 1.0;
        this.audio.playBombDrop(cfg.group);
        this.dropTimer = cfg.dropInterval * (0.9 + Math.random() * 0.2);
      }
    }

    // Update continuous sizzling fuse sound
    this.audio.setFuseIntensity(this.bombs.length);

    // 3. Update falling bombs & collision with buckets
    const halfBucketW = this._getBucketWidth() / 2;
    const catchHalfW = halfBucketW + 10; // generous arcade rim catch

    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.y += b.vy * dt;
      b.sparkPhase += dt * 18;

      // Emit occasional fuse sparks
      if (Math.random() < dt * 28) {
        this.particles.push({
          x: b.x + 5 + (Math.random() - 0.5) * 4,
          y: b.y - 19,
          vx: (Math.random() - 0.5) * 75,
          vy: -30 - Math.random() * 65,
          gravity: 220,
          r: 1.5 + Math.random() * 2,
          color: Math.random() < 0.5 ? "#fef08a" : "#f97316",
          life: 0.18 + Math.random() * 0.16,
          maxLife: 0.34,
          type: "spark",
        });
      }

      // Check catch against active buckets (from topmost bucket down)
      let caught = false;
      for (let slot = this.bucketsCount - 1; slot >= 0; slot--) {
        const bucketY = this._getBucketStackTopY(slot);
        if (
          b.y + b.radius >= bucketY &&
          b.y - b.radius <= bucketY + 26 &&
          Math.abs(b.x - this.bucketX) <= catchHalfW
        ) {
          caught = true;
          this.bucketBounce[slot] = 1.0;
          this.streak++;
          this.totalCaught++;
          this._spawnSplashParticles(b.x, bucketY + 4);
          this.audio.playCatch(this.streak, cfg.group);
          this.input.rumble(0.12, 0.2, 45);
          this._addScore(b.pts, b.x, bucketY - 10);
          this.bombs.splice(i, 1);
          break;
        }
      }
      if (caught) continue;

      // Check ground miss -> KABOOM!
      if (b.y + b.radius >= GROUND_Y) {
        this._triggerMiss(b);
        return;
      }
    }

    // 4. Wave cleared check
    if (this.bombsRemainingInWave === 0 && this.bombs.length === 0) {
      this.audio.setFuseIntensity(0);
      this.audio.playWaveClear();
      const nextWave = Math.min(WAVE_CONFIG.length - 1, this.waveIndex + 1);
      if (nextWave > this.waveIndex) {
        this._showToast(`WAVE ${WAVE_CONFIG[nextWave].group} — FASTER!`);
      } else {
        this._showToast(`MAX SPEED WAVE CLEARED!`);
      }
      this._prepareWave(nextWave);
      // Brief pause between waves before next barrage starts
      this.dropTimer = 0.85;
    }
  }

  _updateEffects(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const progress = 1 - s.life / s.maxLife;
      s.r = 8 + (s.maxR - 8) * (1 - Math.pow(1 - progress, 3));
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y -= 48 * dt;
    }
  }

  // ==================== RENDERING ====================

  _render() {
    const ctx = this.ctx;
    ctx.save();

    // Apply camera shake on explosion
    if (this.shakeTime > 0) {
      const mag = this.shakeIntensity * (this.shakeTime / 0.48);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    this._drawSkyAndCity(ctx);
    this._drawPlayfield(ctx);
    this._drawLedge(ctx);
    this._drawMadBomber(ctx);
    this._drawBombs(ctx);
    this._drawBuckets(ctx);
    this._drawEffects(ctx);
    this._drawBottomBar(ctx);

    if (this.state === "ready") {
      this._drawReadyPrompt(ctx);
    }

    // Explosion screen flash
    if (this.screenFlash > 0) {
      ctx.fillStyle = `rgba(255, 160, 60, ${this.screenFlash * 0.42})`;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }

    ctx.restore();
  }

  _drawSkyAndCity(ctx) {
    // Rich cobalt twilight sky (homage to Atari Kaboom!'s vivid blue sky)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, SKY_H);
    skyGrad.addColorStop(0, "#0b1a4a");
    skyGrad.addColorStop(0.55, "#16358c");
    skyGrad.addColorStop(1, "#2454c4");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, CANVAS_W, SKY_H);

    // Subtle horizon glow
    const glow = ctx.createRadialGradient(CANVAS_W / 2, SKY_H, 40, CANVAS_W / 2, SKY_H, 460);
    glow.addColorStop(0, "rgba(96, 165, 250, 0.25)");
    glow.addColorStop(1, "rgba(96, 165, 250, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CANVAS_W, SKY_H);

    // Twinkling stars
    for (const s of this.stars) {
      const alpha = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(this.time * 2.4 + s.phase));
      ctx.fillStyle = `rgba(224, 242, 254, ${alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft clouds
    ctx.fillStyle = "rgba(191, 219, 254, 0.1)";
    for (const c of this.clouds) {
      ctx.beginPath();
      ctx.roundRect(c.x, c.y, c.w, 18, 9);
      ctx.roundRect(c.x + 18, c.y - 10, c.w * 0.62, 16, 8);
      ctx.fill();
    }

    // Stylized city skyline
    for (const b of this.buildings) {
      ctx.fillStyle = b.shade;
      ctx.fillRect(b.x, LEDGE_Y - b.h, b.w, b.h);

      // Subtle rim highlight on roof
      ctx.fillStyle = "rgba(148, 163, 184, 0.16)";
      ctx.fillRect(b.x, LEDGE_Y - b.h, b.w, 2);

      // Windows
      for (const w of b.windows) {
        ctx.fillStyle = w.lit
          ? w.warm
            ? "rgba(253, 224, 71, 0.65)"
            : "rgba(125, 211, 252, 0.55)"
          : "rgba(15, 23, 42, 0.45)";
        ctx.fillRect(w.x, w.y, 6, 8);
      }
    }
  }

  _drawPlayfield(ctx) {
    // Lush modern green playfield (direct homage to Atari Kaboom!'s iconic green wall/lawn)
    const fieldGrad = ctx.createLinearGradient(0, LEDGE_Y, 0, GROUND_Y);
    fieldGrad.addColorStop(0, "#3b8a28");
    fieldGrad.addColorStop(0.5, "#2f7420");
    fieldGrad.addColorStop(1, "#1e5214");
    ctx.fillStyle = fieldGrad;
    ctx.fillRect(0, LEDGE_Y, CANVAS_W, GROUND_Y - LEDGE_Y);

    // Subtle vertical lawn stripes for depth
    ctx.fillStyle = "rgba(255, 255, 255, 0.032)";
    const stripeW = 64;
    for (let x = 0; x < CANVAS_W; x += stripeW * 2) {
      ctx.fillRect(x, LEDGE_Y, stripeW, GROUND_Y - LEDGE_Y);
    }

    // Soft side vignette
    const vig = ctx.createRadialGradient(
      CANVAS_W / 2,
      (LEDGE_Y + GROUND_Y) / 2,
      200,
      CANVAS_W / 2,
      (LEDGE_Y + GROUND_Y) / 2,
      620
    );
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.28)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, LEDGE_Y, CANVAS_W, GROUND_Y - LEDGE_Y);

    // Dynamic warm glow on the playfield under falling bombs
    for (const b of this.bombs) {
      const g = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, 56);
      g.addColorStop(0, "rgba(251, 146, 60, 0.24)");
      g.addColorStop(1, "rgba(251, 146, 60, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 56, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawLedge(ctx) {
    // Parapet top wall where the Mad Bomber runs
    const ledgeGrad = ctx.createLinearGradient(0, LEDGE_Y - 6, 0, LEDGE_Y + 12);
    ledgeGrad.addColorStop(0, "#64748b");
    ledgeGrad.addColorStop(0.4, "#475569");
    ledgeGrad.addColorStop(1, "#1e293b");
    ctx.fillStyle = ledgeGrad;
    ctx.fillRect(0, LEDGE_Y - 5, CANVAS_W, 14);

    // Shadow cast onto green wall below ledge
    const shadowGrad = ctx.createLinearGradient(0, LEDGE_Y + 9, 0, LEDGE_Y + 26);
    shadowGrad.addColorStop(0, "rgba(0,0,0,0.38)");
    shadowGrad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(0, LEDGE_Y + 9, CANVAS_W, 17);
  }

  _drawMadBomber(ctx) {
    const b = this.bomber;
    const bob = Math.abs(Math.sin(b.animTime * 2.2)) * 3.5;
    const lean = this.state === "playing" ? b.dir * 0.08 : 0;

    ctx.save();
    ctx.translate(b.x, LEDGE_Y - 4 - bob);
    ctx.rotate(lean);

    // Drop shadow on ledge
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(0, 4 + bob, 20, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Torso — iconic black & white striped prison uniform
    const bodyW = 34;
    const bodyH = 38;
    const bodyX = -bodyW / 2;
    const bodyY = -bodyH;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(bodyX, bodyY, bodyW, bodyH, 7);
    ctx.clip();

    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(bodyX, bodyY, bodyW, bodyH);

    ctx.fillStyle = "#0f172a";
    for (let y = bodyY + 4; y < bodyY + bodyH; y += 9) {
      ctx.fillRect(bodyX, y, bodyW, 4.5);
    }
    ctx.restore();

    // Arms (animate slightly when dropping a bomb)
    const armOffset = b.throwAnim * 6;
    ctx.fillStyle = "#e2e8f0";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    // Left arm
    ctx.beginPath();
    ctx.roundRect(-23, -34 + armOffset, 7, 22, 3);
    ctx.fill();
    ctx.stroke();
    // Right arm
    ctx.beginPath();
    ctx.roundRect(16, -34 + armOffset, 7, 22, 3);
    ctx.fill();
    ctx.stroke();

    // Hands
    ctx.fillStyle = "#f5b895";
    ctx.beginPath();
    ctx.arc(-19.5, -10 + armOffset, 4, 0, Math.PI * 2);
    ctx.arc(19.5, -10 + armOffset, 4, 0, Math.PI * 2);
    ctx.fill();

    // Head
    ctx.fillStyle = "#f5b895";
    ctx.beginPath();
    ctx.roundRect(-14, -64, 28, 26, 9);
    ctx.fill();

    // Ears
    ctx.beginPath();
    ctx.arc(-14, -51, 4, 0, Math.PI * 2);
    ctx.arc(14, -51, 4, 0, Math.PI * 2);
    ctx.fill();

    // Iconic flat prisoner/burglar cap
    ctx.fillStyle = "#5c3a21";
    ctx.beginPath();
    ctx.roundRect(-16, -74, 32, 12, [6, 6, 2, 2]);
    ctx.fill();
    ctx.fillStyle = "#3b2313";
    ctx.fillRect(-19, -64, 38, 4);

    // Facial Expression
    if (b.expression === "shocked") {
      // Wide shocked eyes + O-mouth (10,000 pts easter egg!)
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(-5.5, -53, 4.2, 0, Math.PI * 2);
      ctx.arc(5.5, -53, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(-5.5, -53, 1.8, 0, Math.PI * 2);
      ctx.arc(5.5, -53, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Open shocked mouth
      ctx.fillStyle = "#7f1d1d";
      ctx.beginPath();
      ctx.ellipse(0, -43, 4.5, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (b.expression === "smile") {
      // Gleeful villainous smile when you miss!
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(-5.5, -54, 2.3, 0, Math.PI * 2);
      ctx.arc(5.5, -54, 2.3, 0, Math.PI * 2);
      ctx.fill();

      // Big grin
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, -46, 7.5, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      // Classic angry/frowning Mad Bomber
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(-5.5, -53, 2.3, 0, Math.PI * 2);
      ctx.arc(5.5, -53, 2.3, 0, Math.PI * 2);
      ctx.fill();

      // Furrowed brows
      ctx.strokeStyle = "#3b2313";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-10, -58);
      ctx.lineTo(-2, -55.5);
      ctx.moveTo(10, -58);
      ctx.lineTo(2, -55.5);
      ctx.stroke();

      // Frown
      ctx.strokeStyle = "#7f1d1d";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, -40, 6, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawBombs(ctx) {
    for (const b of this.bombs) {
      ctx.save();
      ctx.translate(b.x, b.y);

      // Fuse
      ctx.strokeStyle = "#d6c7a1";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.quadraticCurveTo(4, -22, 9, -20);
      ctx.stroke();

      // Brass cap
      ctx.fillStyle = "#b45309";
      ctx.fillRect(-5, -17, 10, 5);

      // Iron bomb body with 3D metallic gradient
      const bodyGrad = ctx.createRadialGradient(-5, -5, 2, 0, 0, b.radius);
      bodyGrad.addColorStop(0, "#475569");
      bodyGrad.addColorStop(0.4, "#1e293b");
      bodyGrad.addColorStop(1, "#020617");
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
      ctx.fill();

      // Specular highlight
      ctx.fillStyle = "rgba(255, 255, 255, 0.32)";
      ctx.beginPath();
      ctx.ellipse(-5, -5, 4.5, 2.5, -0.6, 0, Math.PI * 2);
      ctx.fill();

      // Sizzling spark at fuse tip
      const sparkR = 4.5 + Math.sin(b.sparkPhase) * 2;
      const sparkGrad = ctx.createRadialGradient(9, -20, 0, 9, -20, sparkR * 2.2);
      sparkGrad.addColorStop(0, "#ffffff");
      sparkGrad.addColorStop(0.4, "#fde047");
      sparkGrad.addColorStop(0.8, "rgba(249, 115, 22, 0.8)");
      sparkGrad.addColorStop(1, "rgba(249, 115, 22, 0)");
      ctx.fillStyle = sparkGrad;
      ctx.beginPath();
      ctx.arc(9, -20, sparkR * 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  _drawBuckets(ctx) {
    const w = this._getBucketWidth();
    const h = 24;

    for (let slot = 0; slot < this.bucketsCount; slot++) {
      const y = this._getBucketStackTopY(slot);
      const bounce = this.bucketBounce[slot] || 0;
      const scaleX = 1 + bounce * 0.1;
      const scaleY = 1 - bounce * 0.14;

      ctx.save();
      ctx.translate(this.bucketX, y + h / 2 + bounce * 4);
      ctx.scale(scaleX, scaleY);

      // Subtle shadow beneath bucket
      ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
      ctx.beginPath();
      ctx.ellipse(0, h / 2 + 3, w * 0.46, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Water surface inside bucket (sloshes with velocity!)
      const sloshPx = this.waterSlosh * 4.5;
      const waterGrad = ctx.createLinearGradient(0, -h / 2 - 4, 0, -h / 2 + 8);
      waterGrad.addColorStop(0, "#7dd3fc");
      waterGrad.addColorStop(1, "#0284c7");
      ctx.fillStyle = waterGrad;
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 4, -h / 2 + 2 + sloshPx);
      ctx.quadraticCurveTo(0, -h / 2 - 4 - Math.abs(sloshPx) * 0.4, w / 2 - 4, -h / 2 + 2 - sloshPx);
      ctx.lineTo(w / 2 - 5, -h / 2 + 9);
      ctx.lineTo(-w / 2 + 5, -h / 2 + 9);
      ctx.closePath();
      ctx.fill();

      // Wooden bucket body (tapered trapezoid)
      const topHalf = w / 2;
      const botHalf = w / 2 - 7;
      const woodGrad = ctx.createLinearGradient(-topHalf, 0, topHalf, 0);
      woodGrad.addColorStop(0, "#78350f");
      woodGrad.addColorStop(0.25, "#b45309");
      woodGrad.addColorStop(0.5, "#d97706");
      woodGrad.addColorStop(0.8, "#92400e");
      woodGrad.addColorStop(1, "#5c270b");

      ctx.fillStyle = woodGrad;
      ctx.beginPath();
      ctx.moveTo(-topHalf, -h / 2 + 3);
      ctx.lineTo(topHalf, -h / 2 + 3);
      ctx.lineTo(botHalf, h / 2);
      ctx.lineTo(-botHalf, h / 2);
      ctx.closePath();
      ctx.fill();

      // Brass/Gold horizontal bands (nodding to the Atari sprite)
      ctx.fillStyle = "#fbbf24";
      ctx.fillRect(-topHalf + 1, -h / 2 + 3, w - 2, 3.5);
      ctx.fillRect(-botHalf - 1, h / 2 - 6, botHalf * 2 + 2, 3);

      // Highlight shimmer on rim
      ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
      ctx.fillRect(-topHalf + 6, -h / 2 + 3.5, w * 0.35, 1.5);

      ctx.restore();
    }
  }

  _drawEffects(ctx) {
    // Shockwaves
    for (const s of this.shockwaves) {
      const alpha = s.life / s.maxLife;
      ctx.save();
      ctx.strokeStyle = `rgba(251, 146, 60, ${alpha * 0.85})`;
      ctx.lineWidth = 4 * alpha;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating score popups
    ctx.save();
    ctx.font = "800 18px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    for (const ft of this.floatingTexts) {
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  _drawBottomBar(ctx) {
    // Sleek dark base strip below GROUND_Y with Activision-inspired rainbow accent + wave progress
    ctx.fillStyle = "#0b1120";
    ctx.fillRect(0, GROUND_Y, CANVAS_W, CANVAS_H - GROUND_Y);

    // Ground rim line
    ctx.fillStyle = "#166534";
    ctx.fillRect(0, GROUND_Y, CANVAS_W, 3);

    // Mini rainbow stripes on left
    const colors = ["#ef4444", "#f97316", "#eab308", "#22c55e"];
    colors.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(20, GROUND_Y + 11 + i * 4.5, 58, 3);
    });

    // Wave progress bar
    const cfg = WAVE_CONFIG[this.waveIndex];
    const doneRatio = Math.max(0, Math.min(1, (cfg.bombs - this.bombsRemainingInWave) / cfg.bombs));
    const barX = 110;
    const barY = GROUND_Y + 15;
    const barW = CANVAS_W - 260;
    const barH = 10;

    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 5);
    ctx.fill();

    const progGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    progGrad.addColorStop(0, "#fbbf24");
    progGrad.addColorStop(1, "#f97316");
    ctx.fillStyle = progGrad;
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(8, barW * doneRatio), barH, 5);
    ctx.fill();

    // Bombs left text on right
    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(
      `WAVE ${cfg.group}  •  ${this.bombsRemainingInWave} LEFT  (${cfg.pts} PTS/BOMB)`,
      CANVAS_W - 20,
      GROUND_Y + 24
    );
  }

  _drawReadyPrompt(ctx) {
    const pulse = 0.72 + 0.28 * Math.sin(this.time * 6);
    ctx.save();
    ctx.fillStyle = "rgba(11, 15, 25, 0.72)";
    ctx.beginPath();
    ctx.roundRect(CANVAS_W / 2 - 210, CANVAS_H / 2 - 36, 420, 72, 16);
    ctx.fill();
    ctx.strokeStyle = `rgba(251, 191, 36, ${pulse})`;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#fef08a";
    ctx.font = "900 22px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("READY! POSITION YOUR BUCKETS", CANVAS_W / 2, CANVAS_H / 2 - 4);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 13px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    ctx.fillText("Press SPACE, Click, Tap LAUNCH, or Gamepad A to start wave", CANVAS_W / 2, CANVAS_H / 2 + 20);
    ctx.restore();
  }

  _loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    this._update(dt);
    this._render();

    requestAnimationFrame((t) => this._loop(t));
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.kaboomGame = new KaboomGame();
});
