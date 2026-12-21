/**
 * Unified Input Manager for KABOOM!
 * Supports:
 * 1. Bluetooth Controllers (Gamepad API with analog stick, D-pad, triggers, rumble)
 *    + Web Bluetooth BLE scanner for custom BLE rotary/paddle controllers
 * 2. Keyboard (ArrowLeft/Right, A/D, Space/Enter, P/Esc, M)
 * 3. On-Screen Controls (Atari Paddle Slider, Left/Right Arcade Buttons, Launch Button)
 * 4. Direct Mouse / Touch drag on the game canvas
 */
class KaboomInput {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks; // { onAction, onPause, onMuteToggle }

    // Normalized bucket position [0..1]
    this.targetNorm = 0.5;
    this.mode = "keyboard"; // "keyboard" | "mouse" | "touch" | "slider" | "gamepad" | "ble"

    // Keyboard state
    this.keys = { left: false, right: false, boost: false };

    // On-screen button state
    this.btnLeft = false;
    this.btnRight = false;

    // Mouse control option
    this.mouseControlEnabled = true;

    // Bluetooth Gamepad settings & state
    this.gpMode = "velocity"; // "velocity" | "paddle"
    this.gpSensitivity = 1.0;
    this.connectedGamepadIndex = null;
    this.connectedGamepadName = "";
    this.prevActionBtn = false;
    this.prevPauseBtn = false;
    this.lastAxisValue = 0;

    // Web Bluetooth (BLE) state
    this.bleDevice = null;
    this.bleCharacteristic = null;

    // DOM Elements
    this.elPaddleTrack = document.getElementById("paddle-track");
    this.elPaddleThumb = document.getElementById("paddle-thumb");
    this.elBtnLeft = document.getElementById("btn-left");
    this.elBtnRight = document.getElementById("btn-right");
    this.elBtnAction = document.getElementById("btn-action");
    this.elActivePill = document.getElementById("active-input-pill");
    this.elBtBtn = document.getElementById("btn-bluetooth");
    this.elBtStatusText = document.getElementById("bt-status-text");

    // Modal DOM Elements
    this.elGpIndicator = document.getElementById("gamepad-indicator");
    this.elGpDesc = document.getElementById("gamepad-status-desc");
    this.elGpTelemetry = document.getElementById("gamepad-telemetry");
    this.elGpName = document.getElementById("gp-name");
    this.elGpAxisDot = document.getElementById("gp-axis-dot");
    this.elBleIndicator = document.getElementById("ble-indicator");
    this.elBleDesc = document.getElementById("ble-status-desc");
    this.elBtnBleScan = document.getElementById("btn-ble-scan");
    this.elBtnBleDisconnect = document.getElementById("btn-ble-disconnect");

    this._bindKeyboard();
    this._bindCanvasPointer();
    this._bindOnScreenControls();
    this._bindGamepadEvents();
    this._bindSettingsUI();
  }

  setModeLabel(mode, label) {
    this.mode = mode;
    if (this.elActivePill) {
      this.elActivePill.textContent = `INPUT: ${label}`;
    }
  }

  _bindKeyboard() {
    window.addEventListener("keydown", (e) => {
      if (["ArrowLeft", "ArrowRight", "Space", " "].includes(e.key) || e.code === "Space") {
        // Allow typing in inputs if any, otherwise prevent page scroll
        if (document.activeElement && ["INPUT", "SELECT"].includes(document.activeElement.tagName)) {
          return;
        }
        e.preventDefault();
      }

      if (e.code === "ArrowLeft" || e.code === "KeyA") {
        this.keys.left = true;
        this.setModeLabel("keyboard", "KEYBOARD");
      } else if (e.code === "ArrowRight" || e.code === "KeyD") {
        this.keys.right = true;
        this.setModeLabel("keyboard", "KEYBOARD");
      } else if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
        this.keys.boost = true;
      } else if (e.code === "Space" || e.code === "Enter") {
        if (!e.repeat) this.callbacks.onAction?.();
      } else if (e.code === "KeyP" || e.code === "Escape") {
        if (!e.repeat) this.callbacks.onPause?.();
      } else if (e.code === "KeyM") {
        if (!e.repeat) this.callbacks.onMuteToggle?.();
      }
    });

    window.addEventListener("keyup", (e) => {
      if (e.code === "ArrowLeft" || e.code === "KeyA") this.keys.left = false;
      if (e.code === "ArrowRight" || e.code === "KeyD") this.keys.right = false;
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") this.keys.boost = false;
    });
  }

  _bindCanvasPointer() {
    let draggingTouch = false;

    const mapClientXToNorm = (clientX) => {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0) return 0.5;
      return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    };

    this.canvas.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse") {
        if (!this.mouseControlEnabled) return;
        this.targetNorm = mapClientXToNorm(e.clientX);
        this.setModeLabel("mouse", "MOUSE PADDLE");
      } else if (draggingTouch) {
        this.targetNorm = mapClientXToNorm(e.clientX);
        this.setModeLabel("touch", "TOUCH DRAG");
      }
    });

    this.canvas.addEventListener("pointerdown", (e) => {
      this.callbacks.onUnlockAudio?.();
      if (e.pointerType !== "mouse") {
        draggingTouch = true;
        this.canvas.setPointerCapture(e.pointerId);
        this.targetNorm = mapClientXToNorm(e.clientX);
        this.setModeLabel("touch", "TOUCH DRAG");
      } else {
        // Clicking canvas launches wave if waiting
        this.callbacks.onCanvasClick?.();
      }
    });

    const endTouch = () => {
      draggingTouch = false;
    };
    this.canvas.addEventListener("pointerup", endTouch);
    this.canvas.addEventListener("pointercancel", endTouch);
  }

  _bindOnScreenControls() {
    // Atari-style Paddle Slider
    let sliderActive = false;
    const updateSlider = (clientX) => {
      const rect = this.elPaddleTrack.getBoundingClientRect();
      if (rect.width <= 0) return;
      const norm = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      this.targetNorm = norm;
      this.setModeLabel("slider", "ON-SCREEN PADDLE");
    };

    this.elPaddleTrack.addEventListener("pointerdown", (e) => {
      this.callbacks.onUnlockAudio?.();
      sliderActive = true;
      this.elPaddleTrack.setPointerCapture(e.pointerId);
      updateSlider(e.clientX);
    });

    this.elPaddleTrack.addEventListener("pointermove", (e) => {
      if (!sliderActive) return;
      updateSlider(e.clientX);
    });

    const stopSlider = () => {
      sliderActive = false;
    };
    this.elPaddleTrack.addEventListener("pointerup", stopSlider);
    this.elPaddleTrack.addEventListener("pointercancel", stopSlider);

    // On-screen Left / Right hold buttons
    const bindHoldBtn = (el, side) => {
      const down = (e) => {
        e.preventDefault();
        this.callbacks.onUnlockAudio?.();
        el.classList.add("pressed");
        if (side === "left") this.btnLeft = true;
        else this.btnRight = true;
        this.setModeLabel("onscreen", "ON-SCREEN BUTTONS");
      };
      const up = () => {
        el.classList.remove("pressed");
        if (side === "left") this.btnLeft = false;
        else this.btnRight = false;
      };
      el.addEventListener("pointerdown", down);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointerleave", up);
      el.addEventListener("pointercancel", up);
    };

    bindHoldBtn(this.elBtnLeft, "left");
    bindHoldBtn(this.elBtnRight, "right");

    this.elBtnAction.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      this.callbacks.onUnlockAudio?.();
      this.elBtnAction.classList.add("pressed");
      this.callbacks.onAction?.();
    });
    const releaseAction = () => this.elBtnAction.classList.remove("pressed");
    this.elBtnAction.addEventListener("pointerup", releaseAction);
    this.elBtnAction.addEventListener("pointerleave", releaseAction);
    this.elBtnAction.addEventListener("pointercancel", releaseAction);
  }

  _bindGamepadEvents() {
    window.addEventListener("gamepadconnected", (e) => {
      this._setGamepadConnected(e.gamepad);
    });

    window.addEventListener("gamepaddisconnected", (e) => {
      if (this.connectedGamepadIndex === e.gamepad.index) {
        this.connectedGamepadIndex = null;
        this.connectedGamepadName = "";
        this._refreshBluetoothUI();
      }
    });
  }

  _setGamepadConnected(gp) {
    this.connectedGamepadIndex = gp.index;
    this.connectedGamepadName = gp.id || `Bluetooth Controller #${gp.index + 1}`;
    this.setModeLabel("gamepad", "BLUETOOTH GAMEPAD");
    this._refreshBluetoothUI();
  }

  _refreshBluetoothUI() {
    const hasGp = this.connectedGamepadIndex !== null;
    const hasBle = Boolean(this.bleDevice && this.bleDevice.gatt?.connected);

    if (this.elBtBtn) {
      this.elBtBtn.classList.toggle("connected", hasGp || hasBle);
    }
    if (this.elBtStatusText) {
      if (hasGp) this.elBtStatusText.textContent = "PAD ON";
      else if (hasBle) this.elBtStatusText.textContent = "BLE ON";
      else this.elBtStatusText.textContent = "BT / PAD";
    }

    if (this.elGpIndicator) {
      this.elGpIndicator.classList.toggle("online", hasGp);
    }
    if (this.elGpTelemetry) {
      this.elGpTelemetry.classList.toggle("hidden", !hasGp);
    }
    if (this.elGpName && hasGp) {
      this.elGpName.textContent = this.connectedGamepadName.slice(0, 34);
    }
    if (this.elGpDesc) {
      this.elGpDesc.textContent = hasGp
        ? "Bluetooth controller active! Use Left Stick, Right Stick, D-Pad, or Triggers to move buckets, and A/Cross/Start to launch."
        : "Pair your Bluetooth controller in your device's Bluetooth settings, then press any button or move a stick to activate it instantly.";
    }

    if (this.elBleIndicator) {
      this.elBleIndicator.classList.toggle("online", hasBle);
    }
    if (this.elBtnBleDisconnect) {
      this.elBtnBleDisconnect.classList.toggle("hidden", !hasBle);
    }
  }

  _bindSettingsUI() {
    const gpModeEl = document.getElementById("gp-mode");
    const gpSensEl = document.getElementById("gp-sensitivity");
    const gpSensVal = document.getElementById("gp-sens-val");
    const mouseToggle = document.getElementById("mouse-control-toggle");

    gpModeEl?.addEventListener("change", () => {
      this.gpMode = gpModeEl.value;
    });

    gpSensEl?.addEventListener("input", () => {
      this.gpSensitivity = parseFloat(gpSensEl.value);
      if (gpSensVal) gpSensVal.textContent = `${this.gpSensitivity.toFixed(1)}x`;
    });

    mouseToggle?.addEventListener("change", () => {
      this.mouseControlEnabled = mouseToggle.checked;
    });

    // Optional Web Bluetooth BLE connection for custom BLE dials/controllers
    this.elBtnBleScan?.addEventListener("click", async () => {
      if (!navigator.bluetooth) {
        if (this.elBleDesc) {
          this.elBleDesc.textContent =
            "Web Bluetooth is not supported in this browser (try Chrome or Edge). Standard Bluetooth gamepads work automatically above!";
        }
        return;
      }
      try {
        if (this.elBleDesc) this.elBleDesc.textContent = "Scanning for Bluetooth LE devices...";
        const device = await navigator.bluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices: [
            "00001812-0000-1000-8000-00805f9b34fb", // HID over GATT
            "battery_service",
            "generic_access",
          ],
        });
        this.bleDevice = device;
        device.addEventListener("gattserverdisconnected", () => {
          this.bleCharacteristic = null;
          if (this.elBleDesc) this.elBleDesc.textContent = "BLE device disconnected.";
          this._refreshBluetoothUI();
        });

        const server = await device.gatt.connect();
        this.setModeLabel("ble", `BLE: ${device.name || "DEVICE"}`);
        if (this.elBleDesc) {
          this.elBleDesc.textContent = `Connected to ${device.name || "Bluetooth LE Device"}. Listening for controller input.`;
        }

        // Try subscribing to any notify characteristic if available (for custom BLE rotary encoders)
        try {
          const services = await server.getPrimaryServices();
          for (const svc of services) {
            const chars = await svc.getCharacteristics();
            for (const ch of chars) {
              if (ch.properties.notify) {
                await ch.startNotifications();
                ch.addEventListener("characteristicvaluechanged", (ev) => {
                  const dv = ev.target.value;
                  if (dv && dv.byteLength > 0) {
                    const byteVal = dv.getUint8(0);
                    this.targetNorm = Math.max(0, Math.min(1, byteVal / 255));
                    this.setModeLabel("ble", `BLE: ${device.name || "PADDLE"}`);
                  }
                });
                this.bleCharacteristic = ch;
                break;
              }
            }
            if (this.bleCharacteristic) break;
          }
        } catch {
          // Standard BLE devices without open notify services still stay connected gracefully
        }

        this._refreshBluetoothUI();
      } catch (err) {
        if (this.elBleDesc) {
          this.elBleDesc.textContent =
            err?.name === "NotFoundError"
              ? "Bluetooth scan cancelled. Standard Bluetooth gamepads work automatically once paired in system settings."
              : `Bluetooth connection note: ${err?.message || "Could not connect."}`;
        }
      }
    });

    this.elBtnBleDisconnect?.addEventListener("click", () => {
      if (this.bleDevice?.gatt?.connected) {
        this.bleDevice.gatt.disconnect();
      }
      this.bleDevice = null;
      this.bleCharacteristic = null;
      this._refreshBluetoothUI();
    });
  }

  /**
   * Trigger subtle controller rumble on supported Bluetooth gamepads
   */
  rumble(strong = 0.4, weak = 0.2, durationMs = 120) {
    if (this.connectedGamepadIndex === null || !navigator.getGamepads) return;
    const gp = navigator.getGamepads()[this.connectedGamepadIndex];
    const actuator = gp?.vibrationActuator;
    if (actuator && typeof actuator.playEffect === "function") {
      actuator
        .playEffect("dual-rumble", {
          startDelay: 0,
          duration: durationMs,
          strongMagnitude: strong,
          weakMagnitude: weak,
        })
        .catch(() => {});
    }
  }

  /**
   * Called once per animation frame with delta time in seconds.
   * Returns updated normalized horizontal bucket position [0..1].
   */
  update(dt, currentNorm) {
    let norm = currentNorm;

    // 1. Poll Bluetooth Gamepads
    if (navigator.getGamepads) {
      const pads = navigator.getGamepads();
      let gp = this.connectedGamepadIndex !== null ? pads[this.connectedGamepadIndex] : null;
      if (!gp) {
        for (let i = 0; i < pads.length; i++) {
          if (pads[i]) {
            gp = pads[i];
            this._setGamepadConnected(gp);
            break;
          }
        }
      }

      if (gp) {
        // Combine Left Stick X, Right Stick X, D-Pad Left/Right, and L2/R2 Triggers
        const deadzone = 0.14;
        let axis = 0;
        const lx = gp.axes[0] || 0;
        const rx = gp.axes[2] || 0;
        if (Math.abs(lx) > deadzone) axis = lx;
        else if (Math.abs(rx) > deadzone) axis = rx;

        // D-pad buttons (standard mapping 14 = left, 15 = right)
        if (gp.buttons[14]?.pressed) axis = -1;
        else if (gp.buttons[15]?.pressed) axis = 1;

        // L2 / R2 analog triggers (buttons 6 & 7)
        const l2 = gp.buttons[6]?.value || 0;
        const r2 = gp.buttons[7]?.value || 0;
        if (axis === 0 && (l2 > 0.1 || r2 > 0.1)) {
          axis = r2 - l2;
        }

        this.lastAxisValue = axis;
        if (this.elGpAxisDot) {
          this.elGpAxisDot.style.left = `${50 + axis * 46}%`;
        }

        if (Math.abs(axis) > 0.01) {
          this.setModeLabel("gamepad", "BLUETOOTH GAMEPAD");
          if (this.gpMode === "paddle") {
            // Direct 1:1 Atari Paddle mapping from stick position
            const mapped = 0.5 + (axis * 0.52 * this.gpSensitivity);
            this.targetNorm = Math.max(0, Math.min(1, mapped));
            norm = this.targetNorm;
          } else {
            // Smooth high-responsiveness velocity mode
            const speed = 1.45 * this.gpSensitivity;
            norm = Math.max(0, Math.min(1, norm + axis * speed * dt));
            this.targetNorm = norm;
          }
        } else if (this.mode === "gamepad" && this.gpMode === "paddle") {
          // Return gently to center only when in direct paddle stick mode
          this.targetNorm = 0.5;
          norm += (this.targetNorm - norm) * Math.min(1, dt * 18);
        }

        // Action button (A/Cross = 0, B/Circle = 1, X = 2)
        const actionPressed = Boolean(gp.buttons[0]?.pressed || gp.buttons[1]?.pressed || gp.buttons[2]?.pressed);
        if (actionPressed && !this.prevActionBtn) {
          this.callbacks.onUnlockAudio?.();
          this.callbacks.onAction?.();
        }
        this.prevActionBtn = actionPressed;

        // Pause button (Start/Options = 9)
        const pausePressed = Boolean(gp.buttons[9]?.pressed);
        if (pausePressed && !this.prevPauseBtn) {
          this.callbacks.onPause?.();
        }
        this.prevPauseBtn = pausePressed;
      }
    }

    // 2. Keyboard & On-Screen Directional Buttons
    const moveDir = (this.keys.right || this.btnRight ? 1 : 0) - (this.keys.left || this.btnLeft ? 1 : 0);
    if (moveDir !== 0) {
      const speed = this.keys.boost ? 1.85 : 1.28;
      norm = Math.max(0, Math.min(1, norm + moveDir * speed * dt));
      this.targetNorm = norm;
    } else if (["mouse", "touch", "slider", "ble"].includes(this.mode)) {
      // Crisp, near-instant paddle tracking with micro-smoothing
      const lerp = 1 - Math.exp(-36 * dt);
      norm += (this.targetNorm - norm) * lerp;
    }

    // Sync the on-screen paddle thumb visual position
    if (this.elPaddleThumb && this.elPaddleTrack) {
      const trackW = this.elPaddleTrack.clientWidth;
      const thumbW = this.elPaddleThumb.clientWidth || 64;
      const usable = Math.max(1, trackW - thumbW);
      const px = norm * usable + thumbW / 2;
      this.elPaddleThumb.style.left = `${px}px`;
      this.elPaddleTrack.setAttribute("aria-valuenow", String(Math.round(norm * 100)));
    }

    return norm;
  }
}

window.KaboomInput = KaboomInput;
