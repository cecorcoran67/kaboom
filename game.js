/**
 * CANNONBALL COVE — High Seas Arcade
 * Uses the illustrated Cannonball Cove background and sprite artwork
 * (Captain Blackpowder, Water Barrels, Flaming Cannonballs) with
 * smooth client-side chroma-keying, 8 escalating waves, chain-reaction
 * broadside explosions, and Bluetooth / keyboard / on-screen Helm controls.
 */

const CANVAS_W = 960;
const CANVAS_H = 640;

const PLAY_H = 600; // Tall playfield for generous vertical drop reaction space
const BG_TOP_CROP = 0.095; // Trim slight top sky so the upper deck beam sits higher
const DECK_Y = 152; // Top wooden deck beam where Captain Blackpowder runs
const GROUND_Y = PLAY_H;
const PLAY_LEFT = 98;
const PLAY_RIGHT = CANVAS_W - 98;

// 8-Wave Escalating Progression Table
const WAVE_CONFIG = [
  { group: 1, shots: 10,  pts: 1, captainSpeed: 195, dropInterval: 0.72, fallSpeed: 220, turnChance: 0.9 },
  { group: 2, shots: 20,  pts: 2, captainSpeed: 255, dropInterval: 0.56, fallSpeed: 255, turnChance: 1.2 },
  { group: 3, shots: 30,  pts: 3, captainSpeed: 325, dropInterval: 0.45, fallSpeed: 295, turnChance: 1.5 },
  { group: 4, shots: 40,  pts: 4, captainSpeed: 395, dropInterval: 0.37, fallSpeed: 335, turnChance: 1.8 },
  { group: 5, shots: 50,  pts: 5, captainSpeed: 465, dropInterval: 0.31, fallSpeed: 375, turnChance: 2.1 },
  { group: 6, shots: 75,  pts: 6, captainSpeed: 530, dropInterval: 0.255, fallSpeed: 415, turnChance: 2.5 },
  { group: 7, shots: 100, pts: 7, captainSpeed: 600, dropInterval: 0.21, fallSpeed: 455, turnChance: 2.9 },
  { group: 8, shots: 150, pts: 8, captainSpeed: 680, dropInterval: 0.175, fallSpeed: 495, turnChance: 3.3 },
];

/**
 * Extracts a clean, halo-free transparent sprite from a magenta (#FF00FF) sheet region
 * and auto-trims transparent padding.
 */
function extractKeyedSprite(img, startRatioX, endRatioX) {
  const sx = Math.floor(img.naturalWidth * startRatioX);
  const sw = Math.floor(img.naturalWidth * (endRatioX - startRatioX));
  const sh = img.naturalHeight;

  const off = document.createElement("canvas");
  off.width = sw;
  off.height = sh;
  const octx = off.getContext("2d", { willReadFrequently: true });
  octx.drawImage(img, sx, 0, sw, sh, 0, 0, sw, sh);

  const imgData = octx.getImageData(0, 0, sw, sh);
  const d = imgData.data;

  let minX = sw, minY = sh, maxX = 0, maxY = 0;

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const idx = (y * sw + x) * 4;
      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];

      // Measure how strongly pixel matches magenta (#FF00FF)
      const magentaExcess = Math.min(r, b) - g;

      if (magentaExcess > 52 && r > 115 && b > 115) {
        d[idx + 3] = 0;
      } else if (magentaExcess > 14 && r > 80 && b > 80) {
        // Feathered edge + magenta despill so dark outlines & water stay crisp
        const t = (magentaExcess - 14) / (52 - 14);
        d[idx + 3] = Math.round(255 * (1 - t));
        const cap = Math.min(255, g + 14);
        d[idx] = Math.min(r, cap);
        d[idx + 2] = Math.min(b, cap);
      }

      if (d[idx + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  octx.putImageData(imgData, 0, 0);

  if (maxX <= minX || maxY <= minY) return off;

  const trimW = maxX - minX + 1;
  const trimH = maxY - minY + 1;
  const trimmed = document.createElement("canvas");
  trimmed.width = trimW;
  trimmed.height = trimH;
  trimmed.getContext("2d").drawImage(off, minX, minY, trimW, trimH, 0, 0, trimW, trimH);
  return trimmed;
}

class CannonballGame {
  constructor() {
    this.canvas = document.getElementById("game-canvas");
    this.ctx = this.canvas.getContext("2d");
    this.canvasFrame = document.getElementById("canvas-frame");

    // HUD & UI elements
    this.elScore = document.getElementById("hud-score");
    this.elHigh = document.getElementById("hud-high");
    this.elWave = document.getElementById("hud-wave");
    this.elBarrels = document.getElementById("hud-buckets");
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

    // Illustrated Mockup Assets
    this.assets = {
      bg: null,
      captain: null,
      barrel: null,
      cannonball: null,
    };
    this._loadAssets();

    // Audio & Input
    this.audio = new window.CannonballAudio();
    this.input = new window.CannonballInput(this.canvas, {
      onAction: () => this.handleActionButton(),
      onPause: () => this.togglePause(),
      onMuteToggle: () => this.toggleMute(),
      onUnlockAudio: () => this.audio.unlock(),
      onCanvasClick: () => {
        if (this.state === "ready") this.launchWave();
        else if (this.state === "intermission" && this.intermission.time > 0.35) {
          this._finishIntermission();
        }
      },
    });

    // Game state: "title" | "ready" | "playing" | "exploding" | "intermission" | "paused" | "gameover"
    this.state = "title";
    this.prevStateBeforePause = "playing";
    this.wavesCleared = 0;

    // Intermission Theater state
    this.intermission = {
      act: 1,
      time: 0,
      duration: 5.0,
      returnState: "playing",
      cues: {},
      particles: [],
    };

    this.score = 0;
    this.highScore = parseInt(localStorage.getItem("cannonball_cove_high_score") || "0", 10) || 0;
    this.nextBonusBarrelScore = 1000;
    this.awardedMasterGunner = false;
    this.awardedShock = false;
    this.totalCaught = 0;
    this.maxWaveReached = 1;
    this.wavesCleared = 0;
    this.streak = 0;

    this.barrelsCount = 3;
    this.captainMode = false;

    this.waveIndex = 0;
    this.shotsRemainingInWave = WAVE_CONFIG[0].shots;
    this.dropTimer = 0;

    // Barrel stack entity
    this.barrelNorm = 0.5;
    this.barrelX = CANVAS_W / 2;
    this.barrelPrevX = CANVAS_W / 2;
    this.barrelVelX = 0;
    this.barrelTilt = 0;
    this.barrelBounce = [0, 0, 0];

    // Captain Blackpowder entity
    this.captain = {
      x: CANVAS_W / 2,
      dir: 1,
      turnCooldown: 0.4,
      animTime: 0,
      throwAnim: 0,
      expression: "frown", // "frown" | "smile" | "shocked"
    };

    // Active projectiles & effects
    this.cannonballs = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];

    // Explosion chain-reaction state
    this.explosionQueue = [];
    this.explosionTimer = 0;
    this.explosionFinishTimer = 0;
    this.screenFlash = 0;
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this._laughedThisMiss = false;

    this.time = 0;
    this.lastFrameTime = performance.now();

    this._bindUI();
    this._updateHUD();
    this._loop(performance.now());
  }

  _loadAssets() {
    const bgImg = new Image();
    bgImg.onload = () => {
      this.assets.bg = bgImg;
    };
    bgImg.src = "assets/bg_cannonball_cove.jpg";

    const sheetImg = new Image();
    sheetImg.onload = () => {
      this.assets.captain = extractKeyedSprite(sheetImg, 0.0, 0.36);
      this.assets.barrel = extractKeyedSprite(sheetImg, 0.36, 0.67);
      this.assets.cannonball = extractKeyedSprite(sheetImg, 0.67, 1.0);
    };
    sheetImg.src = "assets/sprites_cannonball_cove.jpg";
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

    const btnDiff = document.getElementById("btn-difficulty");
    const diffLabel = document.getElementById("diff-label");
    btnDiff?.addEventListener("click", () => {
      this.audio.unlock();
      this.captainMode = !this.captainMode;
      btnDiff.classList.toggle("pro-mode", this.captainMode);
      if (diffLabel) diffLabel.textContent = this.captainMode ? "CAPTAIN (NARROW)" : "SAILOR";
      this._showToast(
        this.captainMode ? "CAPTAIN MODE: NARROW BARRELS" : "SAILOR MODE: STANDARD BARRELS"
      );
    });

    document.getElementById("btn-mute")?.addEventListener("click", () => {
      this.audio.unlock();
      this.toggleMute();
    });

    document.getElementById("btn-pause")?.addEventListener("click", () => {
      this.audio.unlock();
      this.togglePause();
    });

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
      this.audio.setFlameIntensity(0);
      this.canvasFrame.classList.add("show-cursor");
      this._showOverlay({
        badge: "GAME PAUSED",
        title: "BELAY THAT!",
        desc: "Take a breather, sailor. Your water barrels are standing by.",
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
    if (this.state === "intermission") {
      if (this.intermission.time > 0.35) this._finishIntermission();
      return;
    }
    if (this.state === "title" || this.state === "gameover") {
      this.startNewGame();
    } else if (this.state === "paused") {
      this.togglePause();
    } else if (this.state === "ready") {
      this.launchWave();
    }
  }

  startIntermission(act, returnState = "playing") {
    this.audio.setFlameIntensity(0);
    this.elOverlay.classList.add("hidden");
    this.state = "intermission";
    this.intermission = {
      act,
      time: 0,
      duration: act === 3 ? 5.2 : 4.8,
      returnState,
      cues: {},
      particles: [],
    };
    this.audio.playIntermissionFanfare();
  }

  _finishIntermission() {
    const ret = this.intermission.returnState;
    this.intermission.particles = [];
    this.state = ret;
    if (ret === "title" || ret === "gameover" || ret === "paused") {
      this.elOverlay.classList.remove("hidden");
    } else if (ret === "playing") {
      this.dropTimer = 0.75;
    }
    this._updateHUD();
  }

  startNewGame() {
    this.score = 0;
    this.nextBonusBarrelScore = 1000;
    this.awardedMasterGunner = false;
    this.awardedShock = false;
    this.totalCaught = 0;
    this.maxWaveReached = 1;
    this.wavesCleared = 0;
    this.streak = 0;
    this.barrelsCount = 3;
    this.waveIndex = 0;

    this.cannonballs = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.explosionQueue = [];

    this.captain.x = CANVAS_W / 2;
    this.captain.dir = Math.random() < 0.5 ? -1 : 1;
    this.captain.expression = "frown";

    this.elOverlay.classList.add("hidden");
    this.canvasFrame.classList.remove("show-cursor");

    this._prepareWave(0);
    this.launchWave();
    this._updateHUD();
  }

  _prepareWave(waveIdx) {
    this.waveIndex = Math.max(0, Math.min(WAVE_CONFIG.length - 1, waveIdx));
    const cfg = WAVE_CONFIG[this.waveIndex];
    this.shotsRemainingInWave = cfg.shots;
    this.dropTimer = 0.25;
    this.maxWaveReached = Math.max(this.maxWaveReached, cfg.group);
    this.captain.expression = this.score >= 10000 ? "shocked" : "frown";
    this._updateHUD();
  }

  launchWave() {
    if (this.state === "ready" || this.state === "title" || this.state === "gameover") {
      this.state = "playing";
      this.captain.expression = this.score >= 10000 ? "shocked" : "frown";
      if (this.elBtnAction) this.elBtnAction.textContent = "ACTIVE";
    }
  }

  _getBarrelWidth() {
    return this.captainMode ? 64 : 112;
  }

  _getBarrelStackTopY(index) {
    // Compact 3-barrel stack on the foreground wooden deck to maximize vertical drop space
    const baseBottomY = GROUND_Y - 10;
    const spacing = 36;
    return baseBottomY - (index + 1) * spacing;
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
    if (this.elBarrels) {
      const dots = this.elBarrels.querySelectorAll(".bucket-dot");
      dots.forEach((dot, idx) => {
        dot.classList.toggle("active", idx < this.barrelsCount);
      });
    }
    if (this.elBtnAction) {
      if (this.state === "ready") this.elBtnAction.textContent = "LAUNCH";
      else if (this.state === "playing") this.elBtnAction.textContent = "ACTIVE";
      else this.elBtnAction.textContent = "SAIL";
    }
  }

  _addScore(pts, x, y) {
    this.score = Math.min(999999, this.score + pts);
    if (this.score > this.highScore) {
      this.highScore = this.score;
      localStorage.setItem("cannonball_cove_high_score", String(this.highScore));
    }

    this.floatingTexts.push({
      x,
      y,
      text: `+${pts}`,
      life: 0.72,
      maxLife: 0.72,
      color: "#fef08a",
    });

    while (this.score >= this.nextBonusBarrelScore) {
      this.nextBonusBarrelScore += 1000;
      if (this.barrelsCount < 3) {
        this.barrelsCount++;
        this.audio.playExtraBarrel();
        this._showToast("EXTRA WATER BARREL EARNED!");
      }
    }

    if (!this.awardedMasterGunner && this.score >= 3000) {
      this.awardedMasterGunner = true;
      this.audio.playMilestone();
      this._showToast("MASTER GUNNER RANK UNLOCKED! (3,000 PTS)");
    }

    if (!this.awardedShock && this.score >= 10000) {
      this.awardedShock = true;
      this.captain.expression = "shocked";
      this.audio.playMilestone();
      this._showToast("10,000 PTS! CAPTAIN BLACKPOWDER IS SHOCKED!");
    }

    this._updateHUD();
  }

  _spawnSplashParticles(x, y) {
    for (let i = 0; i < 18; i++) {
      const angle = -Math.PI * (0.14 + Math.random() * 0.72);
      const speed = 115 + Math.random() * 195;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        gravity: 540,
        r: 2.5 + Math.random() * 3.8,
        color: i % 3 === 0 ? "#f0f9ff" : "#38bdf8",
        life: 0.35 + Math.random() * 0.28,
        maxLife: 0.63,
      });
    }
    for (let i = 0; i < 8; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 28,
        y: y - 4,
        vx: (Math.random() - 0.5) * 48,
        vy: -55 - Math.random() * 68,
        gravity: -18,
        r: 6 + Math.random() * 8,
        color: "rgba(255, 255, 255, 0.7)",
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
      });
    }
  }

  _spawnExplosionParticles(x, y, scale = 1.0) {
    this.shockwaves.push({
      x,
      y,
      r: 10,
      maxR: 96 * scale,
      life: 0.4,
      maxLife: 0.4,
    });

    const count = Math.round(34 * scale);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (65 + Math.random() * 290) * scale;
      const palette = ["#ffffff", "#fef08a", "#fb923c", "#ef4444", "#78350f"];
      const color = palette[Math.floor(Math.random() * palette.length)];
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 45,
        gravity: 340,
        r: (3 + Math.random() * 7) * scale,
        color,
        life: 0.4 + Math.random() * 0.45,
        maxLife: 0.85,
      });
    }
  }

  _triggerMiss(missedBall) {
    this.state = "exploding";
    this.streak = 0;
    this.audio.setFlameIntensity(0);
    this.captain.expression = "smile";

    this._spawnExplosionParticles(missedBall.x, GROUND_Y - 12, 1.35);
    this.audio.playExplosion(true);
    this.input.rumble(0.85, 0.5, 260);
    this.screenFlash = 0.75;
    this.shakeTime = 0.48;
    this.shakeIntensity = 14;

    this.explosionQueue = this.cannonballs
      .filter((b) => b !== missedBall)
      .sort((a, b) => b.y - a.y);
    this.cannonballs = [];
    this.explosionTimer = 0.13;
    this.explosionFinishTimer = 0.75;
  }

  _update(dt) {
    this.time += dt;

    if (this.state !== "paused") {
      this.barrelNorm = this.input.update(dt, this.barrelNorm);
      const halfW = this._getBarrelWidth() / 2;
      const minX = PLAY_LEFT + halfW;
      const maxX = PLAY_RIGHT - halfW;
      this.barrelPrevX = this.barrelX;
      this.barrelX = minX + this.barrelNorm * (maxX - minX);
      this.barrelVelX = (this.barrelX - this.barrelPrevX) / Math.max(0.001, dt);

      const targetTilt = Math.max(-0.08, Math.min(0.08, this.barrelVelX / 11000));
      this.barrelTilt += (targetTilt - this.barrelTilt) * Math.min(1, dt * 14);
    }

    for (let i = 0; i < 3; i++) {
      if (this.barrelBounce[i] > 0) {
        this.barrelBounce[i] = Math.max(0, this.barrelBounce[i] - dt * 5.5);
      }
    }

    if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - dt * 2.2);
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);

    this._updateEffects(dt);

    if (this.state === "intermission") {
      this._updateIntermission(dt);
      return;
    }

    if (this.state === "title") {
      this.captain.animTime += dt * 4;
      this.captain.x += this.captain.dir * 120 * dt;
      if (this.captain.x < PLAY_LEFT + 36) {
        this.captain.x = PLAY_LEFT + 36;
        this.captain.dir = 1;
      } else if (this.captain.x > PLAY_RIGHT - 36) {
        this.captain.x = PLAY_RIGHT - 36;
        this.captain.dir = -1;
      }
      return;
    }

    if (this.state === "ready") {
      this.captain.animTime += dt * 2.5;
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
          this.audio.playCaptainLaugh();
        }
        if (this.explosionFinishTimer <= 0) {
          this._laughedThisMiss = false;
          this.barrelsCount--;
          if (this.barrelsCount <= 0) {
            this.state = "gameover";
            this.audio.playGameOver();
            this.canvasFrame.classList.add("show-cursor");
            this._updateHUD();
            this._showOverlay({
              badge: "SHIPWRECKED!",
              title: "GAME OVER",
              desc:
                this.score >= 3000
                  ? "Fine seamanship! You earned the rank of Master Gunner!"
                  : "Captain Blackpowder's broadside won this round. Ready for another voyage?",
              btnText: "SAIL AGAIN",
              showStats: true,
            });
          } else {
            this._prepareWave(Math.max(0, this.waveIndex - 1));
            this.state = "ready";
            this._updateHUD();
          }
        }
      }
      return;
    }

    if (this.state !== "playing") return;

    const cfg = WAVE_CONFIG[this.waveIndex];

    // Captain Blackpowder pacing & erratic direction changes
    this.captain.animTime += dt * (cfg.captainSpeed / 42);
    if (this.captain.throwAnim > 0) {
      this.captain.throwAnim = Math.max(0, this.captain.throwAnim - dt * 5);
    }

    this.captain.x += this.captain.dir * cfg.captainSpeed * dt;
    const minX = PLAY_LEFT + 34;
    const maxX = PLAY_RIGHT - 34;

    if (this.captain.x <= minX) {
      this.captain.x = minX;
      this.captain.dir = 1;
      this.captain.turnCooldown = 0.22;
    } else if (this.captain.x >= maxX) {
      this.captain.x = maxX;
      this.captain.dir = -1;
      this.captain.turnCooldown = 0.22;
    } else {
      this.captain.turnCooldown -= dt;
      if (this.captain.turnCooldown <= 0 && Math.random() < cfg.turnChance * dt) {
        this.captain.dir *= -1;
        this.captain.turnCooldown = 0.28 + Math.random() * 0.25;
      }
    }

    // Drop flaming cannonballs
    if (this.shotsRemainingInWave > 0) {
      this.dropTimer -= dt;
      if (this.dropTimer <= 0) {
        this.cannonballs.push({
          x: this.captain.x + this.captain.dir * 12,
          y: DECK_Y + 4,
          vy: cfg.fallSpeed,
          radius: 17,
          pts: cfg.pts,
          flamePhase: Math.random() * Math.PI * 2,
        });
        this.shotsRemainingInWave--;
        this.captain.throwAnim = 1.0;
        this.audio.playShotDrop(cfg.group);
        this.dropTimer = cfg.dropInterval * (0.9 + Math.random() * 0.2);
      }
    }

    this.audio.setFlameIntensity(this.cannonballs.length);

    // Update falling cannonballs & check catches
    const halfBarrelW = this._getBarrelWidth() / 2;
    const catchHalfW = halfBarrelW + 10;

    for (let i = this.cannonballs.length - 1; i >= 0; i--) {
      const b = this.cannonballs[i];
      b.y += b.vy * dt;
      b.flamePhase += dt * 16;

      if (Math.random() < dt * 30) {
        this.particles.push({
          x: b.x + (Math.random() - 0.5) * 14,
          y: b.y - 24,
          vx: (Math.random() - 0.5) * 65,
          vy: -45 - Math.random() * 75,
          gravity: 160,
          r: 1.8 + Math.random() * 2.4,
          color: Math.random() < 0.5 ? "#fde047" : "#f97316",
          life: 0.2 + Math.random() * 0.18,
          maxLife: 0.38,
        });
      }

      let caught = false;
      for (let slot = this.barrelsCount - 1; slot >= 0; slot--) {
        const barrelY = this._getBarrelStackTopY(slot);
        if (
          b.y + b.radius >= barrelY + 6 &&
          b.y - b.radius <= barrelY + 34 &&
          Math.abs(b.x - this.barrelX) <= catchHalfW
        ) {
          caught = true;
          this.barrelBounce[slot] = 1.0;
          this.streak++;
          this.totalCaught++;
          this._spawnSplashParticles(b.x, barrelY + 10);
          this.audio.playCatch(this.streak, cfg.group);
          this.input.rumble(0.12, 0.2, 45);
          this._addScore(b.pts, b.x, barrelY - 8);
          this.cannonballs.splice(i, 1);
          break;
        }
      }
      if (caught) continue;

      if (b.y + b.radius >= GROUND_Y) {
        this._triggerMiss(b);
        return;
      }
    }

    if (this.shotsRemainingInWave === 0 && this.cannonballs.length === 0) {
      this.audio.setFlameIntensity(0);
      this.audio.playWaveClear();
      this.wavesCleared++;
      const clearedGroup = WAVE_CONFIG[this.waveIndex].group;
      const nextWave = Math.min(WAVE_CONFIG.length - 1, this.waveIndex + 1);
      if (nextWave > this.waveIndex) {
        this._showToast(`WAVE ${WAVE_CONFIG[nextWave].group} — FASTER BROADSIDE!`);
      } else {
        this._showToast("MAX SPEED WAVE CLEARED!");
      }
      this._prepareWave(nextWave);
      this.dropTimer = 0.85;

      // Pac-Man style intermissions after Wave 2, Wave 5, and Wave 8 (repeating every 4 waves)
      if (clearedGroup === 2 && this.wavesCleared === 2) {
        this.startIntermission(1, "playing");
      } else if (clearedGroup === 5 && this.wavesCleared === 5) {
        this.startIntermission(2, "playing");
      } else if (this.wavesCleared >= 8 && (this.wavesCleared - 8) % 4 === 0) {
        this.startIntermission(3, "playing");
      }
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
      s.r = 10 + (s.maxR - 10) * (1 - Math.pow(1 - progress, 3));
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

  // ==================== RENDERER ====================

  _render() {
    const ctx = this.ctx;
    ctx.save();

    if (this.shakeTime > 0) {
      const mag = this.shakeIntensity * (this.shakeTime / 0.48);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    this._drawBackground(ctx);

    if (this.state === "intermission") {
      this._drawIntermission(ctx);
      this._drawBottomBar(ctx);
      ctx.restore();
      return;
    }

    this._drawCaptain(ctx);
    this._drawCannonballs(ctx);
    this._drawWaterBarrels(ctx);
    this._drawEffects(ctx);
    this._drawBottomBar(ctx);

    if (this.state === "ready") {
      this._drawReadyPrompt(ctx);
    }

    if (this.screenFlash > 0) {
      ctx.fillStyle = `rgba(255, 160, 60, ${this.screenFlash * 0.42})`;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }

    ctx.restore();
  }

  _drawBackground(ctx) {
    if (this.assets.bg) {
      const sy = Math.floor(this.assets.bg.naturalHeight * BG_TOP_CROP);
      const sh = this.assets.bg.naturalHeight - sy;
      ctx.drawImage(this.assets.bg, 0, sy, this.assets.bg.naturalWidth, sh, 0, 0, CANVAS_W, PLAY_H);
    } else {
      // Fallback warm sunset fill while image loads
      const g = ctx.createLinearGradient(0, 0, 0, PLAY_H);
      g.addColorStop(0, "#7c2d3b");
      g.addColorStop(0.5, "#f59e0b");
      g.addColorStop(1, "#3b2012");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, CANVAS_W, PLAY_H);
    }

    // Subtle warm fire glow halo cast onto the scene around falling cannonballs
    for (const b of this.cannonballs) {
      const glow = ctx.createRadialGradient(b.x, b.y - 6, 4, b.x, b.y - 6, 62);
      glow.addColorStop(0, "rgba(251, 146, 60, 0.24)");
      glow.addColorStop(1, "rgba(251, 146, 60, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(b.x, b.y - 6, 62, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawCaptain(ctx) {
    const c = this.captain;
    const bob = Math.abs(Math.sin(c.animTime * 2.2)) * 4;
    const lean = this.state === "playing" ? c.dir * 0.06 : 0;
    const throwScaleY = 1 - c.throwAnim * 0.08;
    const throwScaleX = 1 + c.throwAnim * 0.06;

    ctx.save();
    ctx.translate(c.x, DECK_Y - 2 - bob);

    // Subtle shadow on the upper wooden deck beam
    ctx.fillStyle = "rgba(25, 10, 4, 0.36)";
    ctx.beginPath();
    ctx.ellipse(0, 2 + bob, 28, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(lean);
    ctx.scale(c.dir * throwScaleX, throwScaleY);

    if (this.assets.captain) {
      const sprite = this.assets.captain;
      const drawH = 98;
      const drawW = (sprite.width / sprite.height) * drawH;
      ctx.drawImage(sprite, -drawW / 2, -drawH + 6, drawW, drawH);
    }

    ctx.restore();

    // Expressive reaction callout above Captain on miss (grin/laugh) or 10,000 pts shock
    if (c.expression === "smile" && this.state === "exploding") {
      ctx.save();
      ctx.font = "900 16px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#1c1008";
      ctx.fillText("HAR HAR!", c.x + 1, DECK_Y - 106 + 1);
      ctx.fillStyle = "#fde047";
      ctx.fillText("HAR HAR!", c.x, DECK_Y - 106);
      ctx.restore();
    } else if (c.expression === "shocked") {
      ctx.save();
      ctx.font = "900 20px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#1c1008";
      ctx.fillText("?!", c.x + 1, DECK_Y - 106 + 1);
      ctx.fillStyle = "#fef08a";
      ctx.fillText("?!", c.x, DECK_Y - 106);
      ctx.restore();
    }
  }

  _drawCannonballs(ctx) {
    for (const b of this.cannonballs) {
      ctx.save();
      ctx.translate(b.x, b.y);

      const flickerScaleX = 1 + Math.sin(b.flamePhase) * 0.05;
      const flickerScaleY = 1 + Math.cos(b.flamePhase * 1.2) * 0.07;

      if (this.assets.cannonball) {
        const sprite = this.assets.cannonball;
        const drawW = 38 * flickerScaleX;
        const drawH = (sprite.height / sprite.width) * 38 * flickerScaleY;
        // Align the iron ball center directly on (0, 0)
        ctx.drawImage(sprite, -drawW / 2, -drawH + 20, drawW, drawH);
      } else {
        ctx.fillStyle = "#1e293b";
        ctx.beginPath();
        ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  _drawWaterBarrels(ctx) {
    const targetW = this._getBarrelWidth();

    // Draw from bottom barrel up so upper barrels overlap cleanly in a tight stack
    for (let slot = 0; slot < this.barrelsCount; slot++) {
      const y = this._getBarrelStackTopY(slot);
      const bounce = this.barrelBounce[slot] || 0;
      const scaleX = 1 + bounce * 0.1;
      const scaleY = 1 - bounce * 0.14;

      ctx.save();
      ctx.translate(this.barrelX, y + 24 + bounce * 4);
      ctx.rotate(this.barrelTilt);
      ctx.scale(scaleX, scaleY);

      if (slot === 0) {
        // Ground contact shadow beneath the bottom barrel
        ctx.fillStyle = "rgba(20, 10, 4, 0.42)";
        ctx.beginPath();
        ctx.ellipse(0, 26, targetW * 0.48, 7, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      if (this.assets.barrel) {
        const sprite = this.assets.barrel;
        const drawW = targetW;
        // Compact barrel height so 3 stacked barrels leave generous vertical reaction space
        const drawH = (sprite.height / sprite.width) * drawW * 0.44;
        ctx.drawImage(sprite, -drawW / 2, -drawH / 2, drawW, drawH);
      }

      ctx.restore();
    }
  }

  _drawEffects(ctx) {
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

    ctx.save();
    ctx.font = "800 18px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    for (const ft of this.floatingTexts) {
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  _drawBottomBar(ctx) {
    ctx.fillStyle = "#180f0a";
    ctx.fillRect(0, GROUND_Y, CANVAS_W, CANVAS_H - GROUND_Y);

    ctx.fillStyle = "#854d27";
    ctx.fillRect(0, GROUND_Y, CANVAS_W, 3);

    // Compass rose icon on bottom-left
    const cx = 34;
    const cy = GROUND_Y + 21;
    ctx.save();
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 9.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7.5);
    ctx.lineTo(cx + 3, cy);
    ctx.lineTo(cx, cy + 7.5);
    ctx.lineTo(cx - 3, cy);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Wave progress bar
    const cfg = WAVE_CONFIG[this.waveIndex];
    const doneRatio = Math.max(0, Math.min(1, (cfg.shots - this.shotsRemainingInWave) / cfg.shots));
    const barX = 62;
    const barY = GROUND_Y + 16;
    const barW = CANVAS_W - 278;
    const barH = 10;

    ctx.fillStyle = "rgba(255, 244, 224, 0.09)";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 5);
    ctx.fill();

    const progGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    progGrad.addColorStop(0, "#fde047");
    progGrad.addColorStop(1, "#ea580c");
    ctx.fillStyle = progGrad;
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(8, barW * doneRatio), barH, 5);
    ctx.fill();

    ctx.fillStyle = "#c2a98f";
    ctx.font = "700 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(
      `WAVE ${cfg.group}  •  ${this.shotsRemainingInWave} LEFT  (${cfg.pts} PTS/SHOT)`,
      CANVAS_W - 20,
      GROUND_Y + 25
    );
  }

  _drawReadyPrompt(ctx) {
    const pulse = 0.72 + 0.28 * Math.sin(this.time * 6);
    ctx.save();
    ctx.fillStyle = "rgba(24, 14, 9, 0.84)";
    ctx.beginPath();
    ctx.roundRect(CANVAS_W / 2 - 215, PLAY_H / 2 - 36, 430, 72, 16);
    ctx.fill();
    ctx.strokeStyle = `rgba(251, 191, 36, ${pulse})`;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#fef08a";
    ctx.font = "900 22px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("READY! POSITION YOUR BARRELS", CANVAS_W / 2, PLAY_H / 2 - 4);

    ctx.fillStyle = "#e7d7c5";
    ctx.font = "600 13px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    ctx.fillText("Press SPACE, Click, Tap LAUNCH, or Gamepad A to start wave", CANVAS_W / 2, PLAY_H / 2 + 20);
    ctx.restore();
  }

  // ==================== INTERMISSION THEATER (ACTS I–III) ====================

  _updateIntermission(dt) {
    const im = this.intermission;
    im.time += dt;

    // Update intermission particles
    for (let i = im.particles.length - 1; i >= 0; i--) {
      const p = im.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        im.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    const t = im.time;
    const stageY = 510;

    // Synchronized sound & particle cues per act
    if (im.act === 1) {
      if (t >= 0.9 && !im.cues.laugh) {
        im.cues.laugh = true;
        this.audio.playCaptainLaugh();
      }
      if (t >= 2.25 && !im.cues.rumble) {
        im.cues.rumble = true;
        this.audio.playGiantRumble();
        this.shakeTime = 1.6;
        this.shakeIntensity = 5;
      }
      // Emit fiery sparks behind the giant rolling cannonball
      if (t > 2.25 && t < 4.55 && Math.random() < dt * 45) {
        const p2 = (t - 2.25) / 2.25;
        const ballX = CANVAS_W + 170 - p2 * (CANVAS_W + 390);
        im.particles.push({
          x: ballX + 36 + (Math.random() - 0.5) * 30,
          y: stageY - 75 + (Math.random() - 0.5) * 55,
          vx: 80 + Math.random() * 120,
          vy: -60 - Math.random() * 120,
          gravity: 260,
          r: 3 + Math.random() * 4,
          color: Math.random() < 0.5 ? "#fde047" : "#f97316",
          life: 0.35 + Math.random() * 0.25,
          maxLife: 0.6,
        });
      }
    } else if (im.act === 2) {
      if (t >= 1.45 && !im.cues.boing) {
        im.cues.boing = true;
        this.audio.playBoing();
      }
      if (t >= 2.15 && !im.cues.geyser) {
        im.cues.geyser = true;
        this.audio.playGeyserSplash();
        this.audio.playSlideWhistle(true);
        this.shakeTime = 0.5;
        this.shakeIntensity = 6;
      }
      // Emit geyser water droplets + steam while geyser blasts Captain
      if (t >= 2.15 && t <= 3.7 && Math.random() < dt * 65) {
        im.particles.push({
          x: 545 + (Math.random() - 0.5) * 44,
          y: stageY - 70 - Math.random() * 190,
          vx: (Math.random() - 0.5) * 180,
          vy: -140 - Math.random() * 160,
          gravity: 520,
          r: 3 + Math.random() * 4.5,
          color: Math.random() < 0.35 ? "#f0f9ff" : "#38bdf8",
          life: 0.4 + Math.random() * 0.25,
          maxLife: 0.65,
        });
      }
    } else if (im.act === 3) {
      if (t >= 1.15 && !im.cues.drop) {
        im.cues.drop = true;
        this.audio.playExplosion(false);
        this.audio.playBoing();
        for (let i = 0; i < 18; i++) {
          im.particles.push({
            x: 245,
            y: stageY - 10,
            vx: (Math.random() - 0.5) * 200,
            vy: -80 - Math.random() * 150,
            gravity: 380,
            r: 2.5 + Math.random() * 3.5,
            color: i % 2 === 0 ? "#fde047" : "#ef4444",
            life: 0.35 + Math.random() * 0.25,
            maxLife: 0.6,
          });
        }
      }
      if (t >= 1.65 && !im.cues.hop1) { im.cues.hop1 = true; this.audio.playBoing(); }
      if (t >= 2.15 && !im.cues.hop2) { im.cues.hop2 = true; this.audio.playBoing(); }
      if (t >= 2.65 && !im.cues.hop3) { im.cues.hop3 = true; this.audio.playBoing(); }
      if (t >= 3.05 && !im.cues.whistle) {
        im.cues.whistle = true;
        this.audio.playSlideWhistle(false);
      }
      if (t >= 3.5 && !im.cues.splash) {
        im.cues.splash = true;
        this.audio.playGeyserSplash();
        this.shakeTime = 0.35;
        this.shakeIntensity = 7;
        for (let i = 0; i < 28; i++) {
          const ang = -Math.PI * (0.12 + Math.random() * 0.76);
          const spd = 130 + Math.random() * 240;
          im.particles.push({
            x: 730,
            y: stageY - 72,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 50,
            gravity: 540,
            r: 3 + Math.random() * 4.5,
            color: i % 3 === 0 ? "#ffffff" : "#38bdf8",
            life: 0.45 + Math.random() * 0.3,
            maxLife: 0.75,
          });
        }
      }
      // Rising steam puffs after Captain dives into the water barrel
      if (t >= 3.6 && Math.random() < dt * 22) {
        im.particles.push({
          x: 730 + (Math.random() - 0.5) * 44,
          y: stageY - 78,
          vx: (Math.random() - 0.5) * 32,
          vy: -55 - Math.random() * 55,
          gravity: -15,
          r: 8 + Math.random() * 10,
          color: "rgba(255, 255, 255, 0.72)",
          life: 0.6 + Math.random() * 0.35,
          maxLife: 0.95,
        });
      }
      // Fiery boot sparks while hopping
      if (t >= 1.15 && t <= 3.1 && Math.random() < dt * 35) {
        const p = (t - 1.15) / 1.95;
        const cx = 245 + p * 355;
        im.particles.push({
          x: cx,
          y: stageY - 12 - Math.abs(Math.sin(p * Math.PI * 4)) * 68,
          vx: -60 + (Math.random() - 0.5) * 50,
          vy: -30 - Math.random() * 50,
          gravity: 200,
          r: 2 + Math.random() * 3,
          color: Math.random() < 0.5 ? "#fde047" : "#f97316",
          life: 0.25 + Math.random() * 0.2,
          maxLife: 0.45,
        });
      }
    }

    if (im.time >= im.duration) {
      this._finishIntermission();
    }
  }

  _drawSpeechBubble(ctx, x, y, text, bg = "#fffbeb", border = "#b45309") {
    ctx.save();
    ctx.font = "900 17px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    const tw = ctx.measureText(text).width;
    const padX = 14;
    const w = tw + padX * 2;
    const h = 32;
    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h, w, h, 12);
    ctx.fill();
    ctx.stroke();

    // Pointer tail
    ctx.beginPath();
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x + 6, y);
    ctx.lineTo(x, y + 9);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#1c1008";
    ctx.textAlign = "center";
    ctx.fillText(text, x, y - 10);
    ctx.restore();
  }

  _drawIntermission(ctx) {
    const im = this.intermission;
    const t = im.time;
    const stageY = 510;

    // Soft dramatic theater spotlight over the ship deck
    ctx.save();
    ctx.fillStyle = "rgba(18, 9, 5, 0.42)";
    ctx.fillRect(0, 0, CANVAS_W, PLAY_H);

    const spot = ctx.createRadialGradient(CANVAS_W / 2, 340, 60, CANVAS_W / 2, 340, 420);
    spot.addColorStop(0, "rgba(254, 240, 138, 0.2)");
    spot.addColorStop(1, "rgba(254, 240, 138, 0)");
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, CANVAS_W, PLAY_H);
    ctx.restore();

    // === ACT I: THE GIANT CANNONBALL ===
    if (im.act === 1) {
      if (t < 2.2) {
        // Part 1: Captain struts left -> right juggling a small flaming cannonball
        const p = t / 2.05;
        const cx = -70 + p * (CANVAS_W + 150);
        const bob = Math.abs(Math.sin(t * 11)) * 7;

        // Captain sprite
        if (this.assets.captain) {
          const sp = this.assets.captain;
          const h = 128;
          const w = (sp.width / sp.height) * h;
          ctx.save();
          ctx.translate(cx, stageY - bob);
          ctx.drawImage(sp, -w / 2, -h, w, h);
          ctx.restore();
        }

        // Juggled small cannonball bouncing above his hand
        if (this.assets.cannonball) {
          const sp = this.assets.cannonball;
          const bw = 40;
          const bh = (sp.height / sp.width) * bw;
          const juggleY = stageY - 125 - Math.abs(Math.sin(t * 7.5)) * 68;
          ctx.drawImage(sp, cx + 28 - bw / 2, juggleY - bh / 2, bw, bh);
        }

        if (t > 0.55 && t < 1.75) {
          this._drawSpeechBubble(ctx, cx, stageY - 146, "HAR HAR!");
        }
      } else {
        // Part 2: Captain sprints right -> left in panic, chased by GIANT blazing cannonball!
        const p = (t - 2.2) / 2.35;
        const cx = CANVAS_W + 60 - p * (CANVAS_W + 280);
        const ballX = CANVAS_W + 250 - p * (CANVAS_W + 340);
        const bob = Math.abs(Math.sin(t * 22)) * 11;

        // Panicking Captain running left (flipped)
        if (this.assets.captain) {
          const sp = this.assets.captain;
          const h = 128;
          const w = (sp.width / sp.height) * h;
          ctx.save();
          ctx.translate(cx, stageY - bob);
          ctx.scale(-1, 1);
          ctx.rotate(-0.14);
          ctx.drawImage(sp, -w / 2, -h, w, h);
          ctx.restore();
        }

        // GIANT blazing cannonball!
        if (this.assets.cannonball) {
          const sp = this.assets.cannonball;
          const bw = 205;
          const bh = (sp.height / sp.width) * bw;
          ctx.save();
          ctx.translate(ballX, stageY - 96);
          ctx.rotate(-t * 4.5);
          ctx.drawImage(sp, -bw / 2, -bh * 0.65, bw, bh);
          ctx.restore();
        }

        if (t > 2.4 && t < 4.2) {
          this._drawSpeechBubble(ctx, cx, stageY - 152, "ABANDON SHIP!", "#fef08a", "#dc2626");
        }
      }
    }

    // === ACT II: GEYSER BACKFIRE ===
    else if (im.act === 2) {
      const barrelX = 610;
      const barrelW = 124;

      // Waiting water barrel on right-center
      if (this.assets.barrel) {
        const sp = this.assets.barrel;
        const bh = (sp.height / sp.width) * barrelW * 0.72;
        const bounce = t >= 2.15 && t <= 2.45 ? Math.sin(((t - 2.15) / 0.3) * Math.PI) * 12 : 0;
        ctx.drawImage(sp, barrelX - barrelW / 2, stageY - bh + bounce, barrelW, bh);
      }

      // Captain sneaks in, trips at 1.45s, gets blasted by water geyser at 2.15s
      let cx = 360;
      let cy = stageY;
      let rot = 0;

      if (t < 1.45) {
        const p = t / 1.45;
        cx = -60 + p * 440;
        cy = stageY - Math.abs(Math.sin(t * 9)) * 6;
      } else if (t < 2.15) {
        cx = 380 + (t - 1.45) * 180;
        const tripP = (t - 1.45) / 0.7;
        cy = stageY - Math.sin(tripP * Math.PI) * 32;
        rot = Math.sin(tripP * Math.PI) * 0.35;
      } else if (t < 3.65) {
        // Blasted high & spinning on top of the water geyser!
        const gp = (t - 2.15) / 1.5;
        cx = 545;
        cy = stageY - 125 - Math.sin(gp * Math.PI) * 95;
        rot = (t - 2.15) * 10;

        // Animated vertical water geyser column blasting from the barrel!
        const geyserH = 190 + Math.sin(t * 28) * 24;
        const gGrad = ctx.createLinearGradient(barrelX, stageY - 70, barrelX - 55, stageY - 70 - geyserH);
        gGrad.addColorStop(0, "rgba(56, 189, 248, 0.92)");
        gGrad.addColorStop(0.6, "rgba(186, 230, 253, 0.85)");
        gGrad.addColorStop(1, "rgba(255, 255, 255, 0.2)");
        ctx.save();
        ctx.strokeStyle = gGrad;
        ctx.lineWidth = 34 + Math.sin(t * 24) * 6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(barrelX, stageY - 68);
        ctx.quadraticCurveTo(barrelX - 18, stageY - 140, cx, cy - 30);
        ctx.stroke();
        ctx.restore();
      } else {
        // Lands dizzy on deck
        cx = 520;
        cy = stageY;
        rot = Math.sin((t - 3.65) * 18) * 0.14;
      }

      if (this.assets.captain) {
        const sp = this.assets.captain;
        const h = 124;
        const w = (sp.width / sp.height) * h;
        ctx.save();
        ctx.translate(cx, cy - h / 2);
        ctx.rotate(rot);
        ctx.drawImage(sp, -w / 2, -h / 2, w, h);
        ctx.restore();
      }

      // Cannonball carried then launched in arc into barrel
      if (t < 2.18 && this.assets.cannonball) {
        const sp = this.assets.cannonball;
        const bw = 42;
        const bh = (sp.height / sp.width) * bw;
        let bx = cx + 34;
        let by = cy - 68;
        if (t >= 1.45) {
          const ap = (t - 1.45) / 0.72;
          bx = 415 + ap * (barrelX - 415);
          by = stageY - 85 - Math.sin(ap * Math.PI) * 190;
        }
        ctx.drawImage(sp, bx - bw / 2, by - bh / 2, bw, bh);
      }

      // Speech & dizzy stars
      if (t >= 1.45 && t < 2.1) {
        this._drawSpeechBubble(ctx, cx, cy - 135, "WHOA!");
      } else if (t >= 2.25 && t < 3.6) {
        this._drawSpeechBubble(ctx, cx, cy - 105, "GLUB GLUB!", "#e0f2fe", "#0284c7");
      } else if (t >= 3.7) {
        // Orbiting cartoon dizzy stars above Captain's hat
        for (let s = 0; s < 3; s++) {
          const a = t * 6 + (s * Math.PI * 2) / 3;
          const sx = cx + Math.cos(a) * 34;
          const sy = stageY - 132 + Math.sin(a) * 9;
          ctx.fillStyle = "#fde047";
          ctx.beginPath();
          ctx.arc(sx, sy, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // === ACT III: HOT FOOT! ===
    else if (im.act === 3) {
      const barrelX = 730;
      const barrelW = 132;

      // Water barrel on the right (drawn after Captain dives in so he splashes inside!)
      const drawTargetBarrel = () => {
        if (!this.assets.barrel) return;
        const sp = this.assets.barrel;
        const bh = (sp.height / sp.width) * barrelW * 0.76;
        const rock = t >= 3.5 ? Math.sin((t - 3.5) * 14) * Math.exp(-(t - 3.5) * 1.4) * 0.14 : 0;
        ctx.save();
        ctx.translate(barrelX, stageY - bh / 2);
        ctx.rotate(rock);
        ctx.drawImage(sp, -barrelW / 2, -bh / 2, barrelW, bh);
        ctx.restore();
      };

      if (t < 3.55) {
        drawTargetBarrel();
      }

      if (t < 3.55) {
        let cx = 245;
        let cy = stageY;
        let rot = 0;

        if (t < 1.15) {
          const p = t / 1.15;
          cx = -60 + p * 305;
          cy = stageY - Math.abs(Math.sin(t * 10)) * 6;
        } else if (t < 3.05) {
          // Hopping wildly across the deck clutching his scorched boot!
          const p = (t - 1.15) / 1.9;
          cx = 245 + p * 355;
          cy = stageY - Math.abs(Math.sin(p * Math.PI * 4)) * 78;
          rot = Math.sin(p * Math.PI * 8) * 0.18;
        } else {
          // High comedic dive straight into the water barrel!
          const dp = (t - 3.05) / 0.5;
          cx = 600 + dp * (barrelX - 600);
          cy = stageY - Math.sin(dp * Math.PI) * 175 - dp * 25;
          rot = dp * Math.PI * 0.9;
        }

        if (this.assets.captain) {
          const sp = this.assets.captain;
          const h = 124;
          const w = (sp.width / sp.height) * h;
          ctx.save();
          ctx.translate(cx, cy - h / 2);
          ctx.rotate(rot);
          ctx.drawImage(sp, -w / 2, -h / 2, w, h);
          ctx.restore();
        }

        // Cannonball dropped onto boot at 1.15s
        if (this.assets.cannonball && t < 1.5) {
          const sp = this.assets.cannonball;
          const bw = 40;
          const bh = (sp.height / sp.width) * bw;
          const by = t < 0.95 ? cy - 70 : stageY - 22;
          const bx = t < 0.95 ? cx + 32 : 245;
          ctx.drawImage(sp, bx - bw / 2, by - bh / 2, bw, bh);
        }

        if (t >= 1.15 && t < 1.9) {
          this._drawSpeechBubble(ctx, cx, cy - 135, "YOWCH!", "#fef08a", "#dc2626");
        } else if (t >= 1.9 && t < 3.05) {
          this._drawSpeechBubble(ctx, cx, cy - 135, "HOT! HOT! HOT!", "#ffedd5", "#ea580c");
        }
      } else {
        // Captain is submerged inside the barrel — draw barrel on top + relief bubble!
        drawTargetBarrel();
        if (t > 3.75) {
          this._drawSpeechBubble(ctx, barrelX, stageY - 125, "AAAHH...", "#e0f2fe", "#0284c7");
        }
      }
    }

    // Draw intermission particles
    for (const p of im.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Classic Arcade Cinema Letterbox Bars + Act Title
    const curtainEase = Math.min(1, t / 0.25);
    const topBarH = 62 * curtainEase;
    const botBarH = 44 * curtainEase;

    ctx.fillStyle = "rgba(18, 10, 6, 0.94)";
    ctx.fillRect(0, 0, CANVAS_W, topBarH);
    ctx.fillRect(0, PLAY_H - botBarH, CANVAS_W, botBarH);

    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(0, topBarH - 2, CANVAS_W, 2);
    ctx.fillRect(0, PLAY_H - botBarH, CANVAS_W, 2);

    if (curtainEase > 0.7) {
      const titles = {
        1: "INTERMISSION — ACT I: THE GIANT CANNONBALL",
        2: "INTERMISSION — ACT II: GEYSER BACKFIRE",
        3: "INTERMISSION — ACT III: HOT FOOT!",
      };
      ctx.fillStyle = "#fde047";
      ctx.font = "900 20px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(titles[im.act] || "INTERMISSION", CANVAS_W / 2, 39);

      ctx.fillStyle = "#c2a98f";
      ctx.font = "700 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      ctx.fillText("PRESS SPACE, CLICK, OR GAMEPAD A TO SKIP", CANVAS_W / 2, PLAY_H - 17);
    }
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
  window.cannonballGame = new CannonballGame();
});
