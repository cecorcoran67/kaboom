import SwiftUI
import SpriteKit

struct ContentView: View {
    @ObservedObject var model: GameModel
    @ObservedObject private var gameCenter = GameCenterManager.shared
    @State private var scene: CannonballScene?
    @State private var showSettingsSheet = false

    #if os(iOS)
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    private var isCompact: Bool { horizontalSizeClass == .compact }
    #else
    private var isCompact: Bool { false }
    #endif

    private let bgDeep = Color(red: 0.08, green: 0.05, blue: 0.04)
    private let panelBg = Color(red: 0.16, green: 0.10, blue: 0.07)
    private let gold = Color(red: 0.98, green: 0.75, blue: 0.14)
    private let muted = Color(red: 0.76, green: 0.66, blue: 0.56)

    private var readySubtitle: String {
        #if os(tvOS)
        return String(localized: "Press Siri Remote Click or Controller A to launch")
        #elseif os(macOS)
        return String(localized: "Click, press Space, or press Controller A to launch")
        #else
        return String(localized: "Tap anywhere or press Controller A to launch")
        #endif
    }

    var body: some View {
        ZStack {
            bgDeep.ignoresSafeArea()

            VStack(spacing: isCompact ? 6 : 8) {
                hudBar

                // Main SpriteKit Game Stage
                GeometryReader { geo in
                    ZStack {
                        if let activeScene = scene {
                            SpriteView(scene: activeScene)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                                        .stroke(gold.opacity(0.28), lineWidth: 1.5)
                                )
                        }

                        // Toast Banner
                        if let toast = model.toastMessage {
                            VStack {
                                Text(toast)
                                    .font(.caption.weight(.heavy))
                                    .foregroundStyle(Color(red: 1.0, green: 0.94, blue: 0.54))
                                    .padding(.horizontal, 16)
                                    .padding(.vertical, 8)
                                    .background(Color.black.opacity(0.84), in: Capsule())
                                    .overlay(Capsule().stroke(gold.opacity(0.7), lineWidth: 1))
                                    .padding(.top, 12)
                                Spacer()
                            }
                            .transition(.opacity.combined(with: .move(edge: .top)))
                        }

                        // Ready Prompt
                        if model.phase == .ready {
                            VStack(spacing: 6) {
                                Text("READY! POSITION YOUR BARRELS")
                                    .font(.headline.weight(.black))
                                    .foregroundStyle(gold)
                                Text(readySubtitle)
                                    .font(.caption)
                                    .foregroundStyle(.white.opacity(0.85))
                            }
                            .padding(.horizontal, 20)
                            .padding(.vertical, 12)
                            .background(Color.black.opacity(0.8), in: RoundedRectangle(cornerRadius: 14))
                            .overlay(RoundedRectangle(cornerRadius: 14).stroke(gold, lineWidth: 1.5))
                            .padding(.horizontal, 16)
                        }

                        // Title / Pause / Game Over Overlay
                        if model.phase == .title || model.phase == .paused || model.phase == .gameOver {
                            overlayCard
                        }
                    }
                    .onAppear {
                        if scene == nil {
                            let s = CannonballScene(model: model, size: maxSize(geo.size))
                            scene = s
                        }
                    }
                    .onChange(of: geo.size) { _, newSize in
                        scene?.size = maxSize(newSize)
                    }
                }

                // Bottom Wave Progress Strip
                waveProgressBar

                // Helm Slider Dock (iPhone, iPad, Mac — hidden on Apple TV where Siri Remote / Gamepad controls)
                #if !os(tvOS)
                helmDock
                #endif
            }
            .padding(.horizontal, isCompact ? 8 : 10)
            .padding(.vertical, isCompact ? 4 : 8)
        }
        .sheet(isPresented: $showSettingsSheet) {
            settingsSheet
        }
        #if os(tvOS)
        .onPlayPauseCommand {
            model.onTogglePause?()
        }
        #endif
    }

    private func maxSize(_ s: CGSize) -> CGSize {
        CGSize(width: max(300, s.width), height: max(300, s.height))
    }

    // MARK: - Top HUD (Ultra-compact single row on iPhone, full HUD on iPad/Mac/tvOS)

    private var hudBar: some View {
        HStack(spacing: isCompact ? 6 : 10) {
            if !isCompact {
                VStack(alignment: .leading, spacing: 1) {
                    Text("CANNONBALL COVE")
                        .font(.system(size: 14, weight: .black, design: .rounded))
                        .foregroundStyle(gold)
                        .lineLimit(1)
                        .fixedSize()
                    Text(model.controllerName ?? model.inputModeLabel)
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(muted)
                        .lineLimit(1)
                }

                Spacer(minLength: 4)
            }

            statPill(label: String(localized: "SCORE"), value: model.score.formatted(), accent: gold)
            statPill(label: String(localized: "HIGH"), value: model.highScore.formatted(), accent: .white)
            statPill(label: isCompact ? String(localized: "W") : String(localized: "WAVE"), value: "\(model.waveGroup)", accent: .white)

            // Barrels indicator
            HStack(spacing: 4) {
                ForEach(0..<3, id: \.self) { idx in
                    RoundedRectangle(cornerRadius: 3)
                        .fill(idx < model.barrelsCount ? Color.cyan : Color.white.opacity(0.14))
                        .frame(width: 9, height: 12)
                        .overlay(
                            RoundedRectangle(cornerRadius: 3)
                                .stroke(gold.opacity(idx < model.barrelsCount ? 0.9 : 0.2), lineWidth: 1)
                        )
                }
            }
            .padding(.horizontal, 7)
            .padding(.vertical, 6)
            .background(Color.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 8))
            .fixedSize()

            if isCompact {
                Spacer(minLength: 2)
            }

            #if !os(tvOS)
            if !isCompact {
                Button {
                    model.captainMode.toggle()
                    model.onDifficultyToggled?(model.captainMode)
                } label: {
                    Text(model.captainMode ? String(localized: "CAPTAIN") : String(localized: "SAILOR"))
                        .font(.system(size: 10, weight: .black))
                        .foregroundStyle(model.captainMode ? .red : .green)
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                        .fixedSize()
                        .padding(.horizontal, 8)
                        .padding(.vertical, 6)
                        .background(Color.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 8))
                }
                .buttonStyle(.plain)
            }

            Button {
                model.isMuted.toggle()
                model.onMuteToggled?(model.isMuted)
            } label: {
                Image(systemName: model.isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(width: 28, height: 28)
                    .background(Color.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 8))
            }
            .buttonStyle(.plain)

            Button {
                showSettingsSheet = true
            } label: {
                Image(systemName: "gearshape.fill")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundStyle(gold)
                    .frame(width: 28, height: 28)
                    .background(Color.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 8))
            }
            .buttonStyle(.plain)
            #endif
        }
        .padding(.horizontal, isCompact ? 8 : 12)
        .padding(.vertical, isCompact ? 5 : 8)
        .background(panelBg, in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(gold.opacity(0.2), lineWidth: 1))
    }

    private func statPill(label: String, value: String, accent: Color) -> some View {
        HStack(spacing: 4) {
            Text(label)
                .font(.system(size: 9, weight: .bold))
                .foregroundStyle(muted)
                .lineLimit(1)
                .minimumScaleFactor(0.72)
            Text(value)
                .font(.system(size: isCompact ? 13 : 14, weight: .heavy).monospacedDigit())
                .foregroundStyle(accent)
                .lineLimit(1)
        }
        .fixedSize()
        .padding(.horizontal, isCompact ? 7 : 9)
        .padding(.vertical, 5)
        .background(Color.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 8))
    }

    // MARK: - Wave Progress Strip

    private var waveProgressBar: some View {
        let ratio = CGFloat(max(0, model.totalShotsInWave - model.shotsRemaining)) / CGFloat(max(1, model.totalShotsInWave))
        return HStack(spacing: 10) {
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(Color.white.opacity(0.1))
                    Capsule()
                        .fill(LinearGradient(colors: [gold, .orange], startPoint: .leading, endPoint: .trailing))
                        .frame(width: max(8, g.size.width * ratio))
                }
            }
            .frame(height: 7)

            Text(String(localized: "W\(model.waveGroup) • \(model.shotsRemaining) LEFT (\(model.ptsPerShot) PTS)"))
                .font(.system(size: 10, weight: .bold).monospacedDigit())
                .foregroundStyle(muted)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
                .fixedSize()
        }
        .padding(.horizontal, 8)
    }

    // MARK: - Thumb-Friendly Helm Slider Dock (iPhone / iPad / Mac)

    #if !os(tvOS)
    private var helmDock: some View {
        HStack(spacing: 10) {
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule()
                        .fill(Color.black.opacity(0.65))
                        .overlay(Capsule().stroke(gold.opacity(0.28), lineWidth: 1))

                    let thumbW: CGFloat = 60
                    let usable = max(1, g.size.width - thumbW)
                    Capsule()
                        .fill(LinearGradient(colors: [Color(red: 0.99, green: 0.88, blue: 0.28), .orange], startPoint: .top, endPoint: .bottom))
                        .frame(width: thumbW, height: 24)
                        .offset(x: model.helmNorm * usable)
                }
                .contentShape(Rectangle())
                .gesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { val in
                            let norm = max(0, min(1, val.location.x / max(1, g.size.width)))
                            model.helmNorm = norm
                            model.inputModeLabel = "HELM SLIDER"
                        }
                )
            }
            .frame(height: 30)

            Button {
                model.onActionPressed?()
            } label: {
                Text(
                    model.phase == .playing
                        ? String(localized: "ACTIVE")
                        : (model.phase == .ready ? String(localized: "LAUNCH") : String(localized: "SAIL"))
                )
                    .font(.system(size: 12, weight: .black))
                    .foregroundStyle(.white)
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                    .fixedSize()
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(LinearGradient(colors: [.orange, Color(red: 0.65, green: 0.2, blue: 0.06)], startPoint: .top, endPoint: .bottom), in: RoundedRectangle(cornerRadius: 10))
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .background(panelBg, in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(gold.opacity(0.2), lineWidth: 1))
    }
    #endif

    // MARK: - Title / Pause / Game Over Overlay

    private var overlayCard: some View {
        VStack(spacing: 14) {
            Text(
                model.phase == .paused
                    ? String(localized: "BELAY THAT!")
                    : (model.phase == .gameOver ? String(localized: "SHIPWRECKED!") : String(localized: "ALL HANDS ON DECK"))
            )
                .font(.caption.weight(.black))
                .foregroundStyle(gold)
                .padding(.horizontal, 12)
                .padding(.vertical, 4)
                .background(gold.opacity(0.15), in: Capsule())

            Text(
                model.phase == .paused
                    ? String(localized: "PAUSED")
                    : (model.phase == .gameOver ? String(localized: "GAME OVER") : "CANNONBALL COVE")
            )
                .font(.system(size: 26, weight: .black, design: .rounded))
                .foregroundStyle(LinearGradient(colors: [.white, gold, .orange], startPoint: .top, endPoint: .bottom))

            if model.phase == .gameOver {
                HStack(spacing: 12) {
                    statPill(label: String(localized: "FINAL"), value: model.score.formatted(), accent: gold)
                    statPill(label: String(localized: "DOUSED"), value: model.totalCaught.formatted(), accent: .cyan)
                    statPill(label: String(localized: "WAVE"), value: "\(model.maxWaveReached)", accent: .white)
                }

                if !model.topScores.isEmpty {
                    topScoresBoard
                }
            } else {
                Text("Douse Captain Blackpowder's flaming cannonballs with your water barrels! Earn a barrel back every 1,000 pts.")
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(0.85))
                    .multilineTextAlignment(.center)
            }

            Button {
                model.onActionPressed?()
            } label: {
                Text(
                    model.phase == .paused
                        ? String(localized: "RESUME")
                        : (model.phase == .gameOver ? String(localized: "SAIL AGAIN") : String(localized: "SET SAIL"))
                )
                    .font(.headline.weight(.black))
                    .foregroundStyle(.black)
                    .frame(maxWidth: 260)
                    .padding(.vertical, 12)
                    .background(LinearGradient(colors: [Color(red: 0.99, green: 0.88, blue: 0.28), .orange], startPoint: .top, endPoint: .bottom), in: RoundedRectangle(cornerRadius: 12))
            }
            #if !os(tvOS)
            .buttonStyle(.plain)
            #endif

            if !model.topScores.isEmpty {
                topScoresBoard
            }

            if gameCenter.isAuthenticated {
                Button {
                    gameCenter.showLeaderboards()
                } label: {
                    Label(String(localized: "Leaderboards"), systemImage: "trophy.fill")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(gold)
                        .padding(.horizontal, 18)
                        .padding(.vertical, 8)
                        .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
                }
                #if !os(tvOS)
                .buttonStyle(.plain)
                #endif
            }
        }
        .padding(22)
        .frame(maxWidth: 380)
        .background(panelBg.opacity(0.96), in: RoundedRectangle(cornerRadius: 20))
        .overlay(RoundedRectangle(cornerRadius: 20).stroke(gold.opacity(0.35), lineWidth: 1.5))
        .shadow(color: .black.opacity(0.6), radius: 24)
        .padding(.horizontal, 16)
    }

    // MARK: - Settings & Controller Sheet

    private var settingsSheet: some View {
        VStack(spacing: 18) {
            Text("Settings & Controls")
                .font(.title3.weight(.black))
                .foregroundStyle(gold)

            Text(
                model.controllerName.map { String(localized: "Bluetooth Controller: \($0)") }
                    ?? String(localized: "Pair any Xbox, PlayStation, 8BitDo, or Switch Pro Bluetooth controller in system settings — it activates automatically.")
            )
                .font(.footnote)
                .foregroundStyle(muted)
                .multilineTextAlignment(.center)

            VStack(spacing: 12) {
                Toggle(isOn: Binding(
                    get: { model.captainMode },
                    set: { val in
                        model.captainMode = val
                        model.onDifficultyToggled?(val)
                    }
                )) {
                    Text("Captain Mode (Narrow Barrels)")
                        .font(.subheadline.weight(.semibold))
                }
                .tint(.orange)

                Toggle(isOn: Binding(
                    get: { model.isMuted },
                    set: { val in
                        model.isMuted = val
                        model.onMuteToggled?(val)
                    }
                )) {
                    Text("Mute Sound")
                        .font(.subheadline.weight(.semibold))
                }
                .tint(.orange)
            }
            .padding(.horizontal, 8)

            if !model.topScores.isEmpty {
                topScoresBoard
            }

            if gameCenter.isAuthenticated {
                Button {
                    showSettingsSheet = false
                    gameCenter.showLeaderboards()
                } label: {
                    Label(String(localized: "Leaderboards"), systemImage: "trophy.fill")
                }
                .buttonStyle(.bordered)
                .tint(gold)
            }

            if model.phase == .playing || model.phase == .paused {
                Button(model.phase == .paused ? String(localized: "Resume Voyage") : String(localized: "Pause Voyage")) {
                    showSettingsSheet = false
                    model.onTogglePause?()
                }
                .buttonStyle(.borderedProminent)
                .tint(.orange)
            }

            Button("Done") { showSettingsSheet = false }
                .padding(.top, 6)
        }
        .padding(24)
        .frame(minWidth: 300)
    }

    // MARK: - Top 5 Personal High Scores Board

    private var topScoresBoard: some View {
        VStack(spacing: 5) {
            Text(String(localized: "TOP 5 HIGH SCORES"))
                .font(.system(size: 10, weight: .black))
                .foregroundStyle(gold)
                .tracking(1.1)

            ForEach(Array(model.topScores.enumerated()), id: \.element.id) { idx, entry in
                HStack(spacing: 8) {
                    Text("#\(idx + 1)")
                        .font(.system(size: 11, weight: .black).monospacedDigit())
                        .foregroundStyle(idx == 0 ? gold : muted)
                        .frame(width: 24, alignment: .leading)

                    Text(entry.score.formatted())
                        .font(.system(size: 13, weight: .heavy).monospacedDigit())
                        .foregroundStyle(.white)

                    Spacer()

                    Text("\(String(localized: "W"))\(entry.wave)")
                        .font(.system(size: 10, weight: .bold).monospacedDigit())
                        .foregroundStyle(muted)

                    Text(entry.captainMode ? String(localized: "CAPTAIN") : String(localized: "SAILOR"))
                        .font(.system(size: 9, weight: .black))
                        .foregroundStyle(entry.captainMode ? .red : .green)
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 4)
                .background(Color.black.opacity(0.38), in: RoundedRectangle(cornerRadius: 7))
            }
        }
        .padding(10)
        .background(Color.black.opacity(0.28), in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(gold.opacity(0.18), lineWidth: 1))
    }
}
