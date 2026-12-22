import Foundation
import GameController

/// Unified Apple GameController manager supporting:
/// - Bluetooth Gamepads (Xbox, PlayStation, 8BitDo, Switch Pro) on iOS, iPadOS, macOS, tvOS
/// - Apple TV Siri Remote (microGamepad touchpad / D-pad)
/// - Keyboard arrow/WASD keys on macOS / iPadOS hardware keyboards
@MainActor
public final class InputController {
    public weak var model: GameModel?

    public var keyLeft: Bool = false
    public var keyRight: Bool = false
    public var keyBoost: Bool = false

    private var activeController: GCController?
    private var prevActionPressed: Bool = false
    private var prevMenuPressed: Bool = false

    public init(model: GameModel) {
        self.model = model
        setupObservers()
        refreshControllers()
    }

    private func setupObservers() {
        NotificationCenter.default.addObserver(
            forName: .GCControllerDidConnect,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in self?.refreshControllers() }
        }

        NotificationCenter.default.addObserver(
            forName: .GCControllerDidDisconnect,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in self?.refreshControllers() }
        }

        GCController.startWirelessControllerDiscovery(completionHandler: nil)
    }

    private func refreshControllers() {
        if let pad = GCController.controllers().first(where: { $0.extendedGamepad != nil })
            ?? GCController.controllers().first {
            activeController = pad
            model?.controllerName = pad.vendorName ?? String(localized: "Bluetooth Controller")
            model?.inputModeLabel = pad.extendedGamepad != nil ? String(localized: "BLUETOOTH PAD") : String(localized: "SIRI REMOTE")
        } else {
            activeController = nil
            model?.controllerName = nil
            #if os(tvOS)
            model?.inputModeLabel = String(localized: "SIRI REMOTE")
            #elseif os(macOS)
            model?.inputModeLabel = String(localized: "KEYBOARD / MOUSE")
            #else
            model?.inputModeLabel = String(localized: "TOUCH / HELM")
            #endif
        }
    }

    /// Polls active GameController and keyboard state once per SpriteKit frame.
    /// Returns the updated normalized horizontal position in [0...1].
    public func poll(dt: CGFloat, currentNorm: CGFloat) -> CGFloat {
        var norm = currentNorm
        var axis: CGFloat = 0

        if let pad = activeController {
            if let ext = pad.extendedGamepad {
                let lx = CGFloat(ext.leftThumbstick.xAxis.value)
                let rx = CGFloat(ext.rightThumbstick.xAxis.value)
                if abs(lx) > 0.14 {
                    axis = lx
                } else if abs(rx) > 0.14 {
                    axis = rx
                } else if ext.dpad.left.isPressed {
                    axis = -1
                } else if ext.dpad.right.isPressed {
                    axis = 1
                } else {
                    let l2 = CGFloat(ext.leftTrigger.value)
                    let r2 = CGFloat(ext.rightTrigger.value)
                    if l2 > 0.1 || r2 > 0.1 {
                        axis = r2 - l2
                    }
                }

                let actionNow = ext.buttonA.isPressed || ext.buttonB.isPressed
                if actionNow && !prevActionPressed {
                    model?.onActionPressed?()
                }
                prevActionPressed = actionNow

                let menuNow = ext.buttonMenu.isPressed
                if menuNow && !prevMenuPressed {
                    model?.onTogglePause?()
                }
                prevMenuPressed = menuNow
            } else if let micro = pad.microGamepad {
                // Apple TV Siri Remote touchpad / directional pad
                let mx = CGFloat(micro.dpad.xAxis.value)
                if abs(mx) > 0.12 {
                    axis = mx
                }
                let actionNow = micro.buttonA.isPressed
                if actionNow && !prevActionPressed {
                    model?.onActionPressed?()
                }
                prevActionPressed = actionNow

                let menuNow = micro.buttonX.isPressed
                if menuNow && !prevMenuPressed {
                    model?.onTogglePause?()
                }
                prevMenuPressed = menuNow
            }
        }

        if abs(axis) > 0.01 {
            norm = max(0, min(1, norm + axis * 1.45 * dt))
            model?.helmNorm = norm
        }

        let keyDir: CGFloat = (keyRight ? 1 : 0) - (keyLeft ? 1 : 0)
        if keyDir != 0 {
            let spd: CGFloat = keyBoost ? 1.85 : 1.3
            norm = max(0, min(1, norm + keyDir * spd * dt))
            model?.helmNorm = norm
        }

        return norm
    }
}
