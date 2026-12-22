import SpriteKit
import SwiftUI

/// Universal 60fps SpriteKit game scene for Cannonball Cove.
/// Automatically adapts between Portrait (iPhone vertical) and Landscape (iPad, Mac, Apple TV),
/// and includes all 8 escalating waves, chain-reaction broadsides, and Acts I–III intermissions.
@MainActor
public final class CannonballScene: SKScene {
    public let model: GameModel
    public let input: InputController

    // Scene layers
    private let worldNode = SKNode()
    private let bgNode = SKSpriteNode()
    private let captainNode = SKSpriteNode()
    private let projectilesLayer = SKNode()
    private let barrelsLayer = SKNode()
    private let effectsLayer = SKNode()
    private let intermissionLayer = SKNode()

    // Cached textures loaded from bundle
    private var texBgLandscape: SKTexture?
    private var texBgPortrait: SKTexture?
    private var texCaptain: SKTexture?
    private var texBarrel: SKTexture?
    private var texCannonball: SKTexture?

    private var barrelNodes: [SKSpriteNode] = []
    private var barrelBounce: [CGFloat] = [0, 0, 0]

    // Active cannonballs
    private struct ActiveShot {
        let node: SKSpriteNode
        var vy: CGFloat
        let pts: Int
        var flamePhase: CGFloat
    }
    private var activeShots: [ActiveShot] = []

    // Dynamic layout metrics (recomputed on resize / orientation change)
    private var isPortrait: Bool = false
    private var deckY: CGFloat = 440
    private var groundY: CGFloat = 14
    private var playLeft: CGFloat = 80
    private var playRight: CGFloat = 880

    // Gameplay state
    private var waveIndex: Int = 0
    private var wavesCleared: Int = 0
    private var dropTimer: TimeInterval = 0
    private var nextBonusBarrelScore: Int = 1000
    private var awardedMasterGunner: Bool = false
    private var awardedShock: Bool = false
    private var streak: Int = 0

    // Captain state
    private var captainNormX: CGFloat = 0.5
    private var captainDir: CGFloat = 1.0
    private var captainTurnCooldown: TimeInterval = 0.4
    private var captainAnimTime: CGFloat = 0
    private var captainThrowAnim: CGFloat = 0

    // Barrel state
    private var barrelNorm: CGFloat = 0.5
    private var barrelPrevX: CGFloat = 0
    private var barrelTilt: CGFloat = 0

    // Explosion chain-reaction state
    private var explosionQueue: [CGPoint] = []
    private var explosionTimer: TimeInterval = 0
    private var explosionFinishTimer: TimeInterval = 0
    private var laughedThisMiss: Bool = false
    private var shakeTime: CGFloat = 0
    private var shakeIntensity: CGFloat = 0

    // Intermission Theater state
    private var intermissionAct: Int = 1
    private var intermissionTime: TimeInterval = 0
    private var intermissionDuration: TimeInterval = 4.8
    private var intermissionReturnPhase: GamePhase = .playing
    private var intermissionCues: Set<String> = []
    private var imCaptainNode = SKSpriteNode()
    private var imBallNode = SKSpriteNode()
    private var imBarrelNode = SKSpriteNode()
    private var imBubbleNode = SKNode()
    private var imGeyserNode = SKShapeNode()
    private var imTitleLabel = SKLabelNode(fontNamed: "AvenirNext-Heavy")
    private var imSkipLabel = SKLabelNode(fontNamed: "AvenirNext-Bold")

    private var prevPhaseBeforePause: GamePhase = .playing
    private var lastUpdateTime: TimeInterval = 0

    public init(model: GameModel, size: CGSize) {
        self.model = model
        self.input = InputController(model: model)
        super.init(size: size)
        self.scaleMode = .resizeFill
        self.backgroundColor = SKColor(red: 0.09, green: 0.05, blue: 0.03, alpha: 1)

        loadTextures()
        setupSceneGraph()
        wireModelCallbacks()
        updateLayout(for: size)
    }

    required init?(coder aDecoder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    private func loadTextures() {
        texBgLandscape = loadBundleTexture(name: "bg_cannonball_cove_landscape", ext: "jpg")
        if let rawPortrait = loadBundleTexture(name: "bg_cannonball_cove_portrait", ext: "jpg") {
            // Trim the extra top 13.5% of empty sky (SpriteKit y=0 is bottom) to maximize vertical play area on iPhone
            texBgPortrait = SKTexture(rect: CGRect(x: 0, y: 0, width: 1, height: 0.865), in: rawPortrait)
        }
        texCaptain     = loadBundleTexture(name: "sprite_captain", ext: "png")
        texBarrel      = loadBundleTexture(name: "sprite_barrel", ext: "png")
        texCannonball  = loadBundleTexture(name: "sprite_cannonball", ext: "png")
    }

    private func loadBundleTexture(name: String, ext: String) -> SKTexture? {
        guard let url = Bundle.main.url(forResource: name, withExtension: ext) else {
            return nil
        }
        #if os(macOS)
        guard let img = NSImage(contentsOf: url) else { return nil }
        return SKTexture(image: img)
        #else
        guard let img = UIImage(contentsOfFile: url.path) else { return nil }
        return SKTexture(image: img)
        #endif
    }

    private func setupSceneGraph() {
        addChild(worldNode)

        bgNode.zPosition = 0
        worldNode.addChild(bgNode)

        captainNode.texture = texCaptain
        captainNode.anchorPoint = CGPoint(x: 0.5, y: 0.05)
        captainNode.zPosition = 10
        worldNode.addChild(captainNode)

        projectilesLayer.zPosition = 20
        worldNode.addChild(projectilesLayer)

        barrelsLayer.zPosition = 30
        worldNode.addChild(barrelsLayer)

        for _ in 0..<3 {
            let b = SKSpriteNode(texture: texBarrel)
            b.anchorPoint = CGPoint(x: 0.5, y: 0.5)
            barrelsLayer.addChild(b)
            barrelNodes.append(b)
        }

        effectsLayer.zPosition = 40
        worldNode.addChild(effectsLayer)

        intermissionLayer.zPosition = 60
        intermissionLayer.isHidden = true
        worldNode.addChild(intermissionLayer)

        setupIntermissionNodes()
    }

    private func setupIntermissionNodes() {
        let dim = SKSpriteNode(color: SKColor(red: 0.07, green: 0.03, blue: 0.02, alpha: 0.45), size: CGSize(width: 2400, height: 2400))
        dim.position = CGPoint(x: size.width / 2, y: size.height / 2)
        dim.name = "im_dim"
        intermissionLayer.addChild(dim)

        imGeyserNode.strokeColor = SKColor(red: 0.35, green: 0.82, blue: 1.0, alpha: 0.9)
        imGeyserNode.lineCap = .round
        imGeyserNode.zPosition = 3
        intermissionLayer.addChild(imGeyserNode)

        imBarrelNode.texture = texBarrel
        imBarrelNode.zPosition = 4
        intermissionLayer.addChild(imBarrelNode)

        imCaptainNode.texture = texCaptain
        imCaptainNode.zPosition = 5
        intermissionLayer.addChild(imCaptainNode)

        imBallNode.texture = texCannonball
        imBallNode.zPosition = 6
        intermissionLayer.addChild(imBallNode)

        imBubbleNode.zPosition = 8
        intermissionLayer.addChild(imBubbleNode)

        imTitleLabel.fontColor = SKColor(red: 0.99, green: 0.88, blue: 0.28, alpha: 1)
        imTitleLabel.horizontalAlignmentMode = .center
        imTitleLabel.verticalAlignmentMode = .center
        imTitleLabel.zPosition = 12
        intermissionLayer.addChild(imTitleLabel)

        imSkipLabel.fontColor = SKColor(red: 0.78, green: 0.67, blue: 0.56, alpha: 1)
        imSkipLabel.horizontalAlignmentMode = .center
        imSkipLabel.verticalAlignmentMode = .center
        #if os(tvOS)
        imSkipLabel.text = String(localized: "PRESS REMOTE CLICK OR BUTTON A TO SKIP")
        #elseif os(macOS)
        imSkipLabel.text = String(localized: "CLICK, PRESS SPACE, OR BUTTON A TO SKIP")
        #else
        imSkipLabel.text = String(localized: "TAP OR PRESS BUTTON A TO SKIP")
        #endif
        imSkipLabel.zPosition = 12
        intermissionLayer.addChild(imSkipLabel)
    }

    private func wireModelCallbacks() {
        model.onStartNewGame = { [weak self] in self?.startNewGame() }
        model.onTogglePause = { [weak self] in self?.togglePause() }
        model.onActionPressed = { [weak self] in self?.handleAction() }
        model.onDifficultyToggled = { [weak self] isCap in
            self?.model.showToast(
                isCap
                    ? String(localized: "CAPTAIN MODE: NARROW BARRELS")
                    : String(localized: "SAILOR MODE: STANDARD BARRELS")
            )
            self?.updateBarrelSizes()
        }
        model.onMuteToggled = { isMuted in
            SoundEngine.shared.isMuted = isMuted
        }
    }

    public override func didChangeSize(_ oldSize: CGSize) {
        super.didChangeSize(oldSize)
        updateLayout(for: size)
    }

    private func updateLayout(for newSize: CGSize) {
        guard newSize.width > 10, newSize.height > 10 else { return }
        isPortrait = newSize.height > newSize.width

        // Pick Portrait or Landscape illustrated Cannonball Cove background
        bgNode.texture = isPortrait ? (texBgPortrait ?? texBgLandscape) : (texBgLandscape ?? texBgPortrait)
        bgNode.position = CGPoint(x: newSize.width / 2, y: newSize.height / 2)
        bgNode.size = newSize

        if isPortrait {
            // Portrait iPhone: with top 13.5% sky trimmed, the upper wooden deck sits at ~81.5% from bottom
            deckY = newSize.height * 0.815
            groundY = newSize.height * 0.032
            playLeft = newSize.width * 0.11
            playRight = newSize.width * 0.89
        } else {
            // Landscape iPad / Mac / Apple TV: upper wooden deck sits at ~68% from bottom
            deckY = newSize.height * 0.675
            groundY = newSize.height * 0.03
            playLeft = newSize.width * 0.10
            playRight = newSize.width * 0.90
        }

        // Scale Captain cleanly to scene height
        if let tex = texCaptain {
            let capH = min(newSize.height * (isPortrait ? 0.135 : 0.18), 130)
            let capW = (tex.size().width / max(1, tex.size().height)) * capH
            captainNode.size = CGSize(width: capW, height: capH)
        }

        updateBarrelSizes()
        positionCaptain()
        positionBarrels()

        // Refresh intermission letterbox bars if needed
        rebuildIntermissionBars()
    }

    private func rebuildIntermissionBars() {
        intermissionLayer.childNode(withName: "im_top_bar")?.removeFromParent()
        intermissionLayer.childNode(withName: "im_bot_bar")?.removeFromParent()
        intermissionLayer.childNode(withName: "im_dim")?.position = CGPoint(x: size.width / 2, y: size.height / 2)

        let topH: CGFloat = isPortrait ? 58 : 66
        let botH: CGFloat = isPortrait ? 42 : 46

        let topBar = SKSpriteNode(color: SKColor(red: 0.08, green: 0.04, blue: 0.02, alpha: 0.94), size: CGSize(width: size.width, height: topH))
        topBar.position = CGPoint(x: size.width / 2, y: size.height - topH / 2)
        topBar.zPosition = 10
        topBar.name = "im_top_bar"
        intermissionLayer.addChild(topBar)

        let botBar = SKSpriteNode(color: SKColor(red: 0.08, green: 0.04, blue: 0.02, alpha: 0.94), size: CGSize(width: size.width, height: botH))
        botBar.position = CGPoint(x: size.width / 2, y: botH / 2)
        botBar.zPosition = 10
        botBar.name = "im_bot_bar"
        intermissionLayer.addChild(botBar)

        imTitleLabel.fontSize = isPortrait ? 15 : 21
        imTitleLabel.position = CGPoint(x: size.width / 2, y: size.height - topH / 2)

        imSkipLabel.fontSize = isPortrait ? 11 : 13
        imSkipLabel.position = CGPoint(x: size.width / 2, y: botH / 2)
    }

    private func currentBarrelWidth() -> CGFloat {
        let base = isPortrait ? size.width * 0.23 : min(size.width * 0.125, 130)
        return model.captainMode ? base * 0.56 : base
    }

    private func updateBarrelSizes() {
        let w = currentBarrelWidth()
        let ratio = (texBarrel?.size().height ?? 400) / max(1, (texBarrel?.size().width ?? 320))
        let h = w * ratio * 0.48
        for node in barrelNodes {
            node.size = CGSize(width: w, height: h)
        }
    }

    private func barrelCenterY(slot: Int) -> CGFloat {
        let spacing = (barrelNodes.first?.size.height ?? 44) * 0.78
        return groundY + (barrelNodes.first?.size.height ?? 44) * 0.55 + CGFloat(slot) * spacing
    }

    private func positionCaptain() {
        let x = playLeft + captainNormX * (playRight - playLeft)
        let bob = abs(sin(captainAnimTime * 2.2)) * 4.0
        captainNode.position = CGPoint(x: x, y: deckY + bob)
        let throwScaleY: CGFloat = 1.0 - captainThrowAnim * 0.08
        let throwScaleX: CGFloat = 1.0 + captainThrowAnim * 0.06
        captainNode.xScale = captainDir * throwScaleX
        captainNode.yScale = throwScaleY
    }

    private func positionBarrels() {
        let halfW = currentBarrelWidth() / 2
        let minX = playLeft + halfW
        let maxX = max(minX + 1, playRight - halfW)
        let x = minX + barrelNorm * (maxX - minX)

        for (slot, node) in barrelNodes.enumerated() {
            node.isHidden = slot >= model.barrelsCount
            let bounce = barrelBounce[slot]
            node.position = CGPoint(x: x, y: barrelCenterY(slot: slot) - bounce * 4)
            node.zRotation = barrelTilt
            node.xScale = 1.0 + bounce * 0.1
            node.yScale = 1.0 - bounce * 0.14
        }
    }

    // MARK: - Game Lifecycle

    public func startNewGame() {
        clearProjectiles()
        model.score = 0
        model.totalCaught = 0
        model.maxWaveReached = 1
        model.barrelsCount = 3
        wavesCleared = 0
        nextBonusBarrelScore = 1000
        awardedMasterGunner = false
        awardedShock = false
        streak = 0
        captainNormX = 0.5
        captainDir = Bool.random() ? 1 : -1

        prepareWave(0)
        model.phase = .playing
        intermissionLayer.isHidden = true
    }

    private func prepareWave(_ idx: Int) {
        waveIndex = max(0, min(kWaveTable.count - 1, idx))
        let spec = kWaveTable[waveIndex]
        model.waveGroup = spec.group
        model.shotsRemaining = spec.shots
        model.totalShotsInWave = spec.shots
        model.ptsPerShot = spec.pts
        model.maxWaveReached = max(model.maxWaveReached, spec.group)
        dropTimer = 0.3
    }

    public func handleAction() {
        switch model.phase {
        case .title, .gameOver:
            startNewGame()
        case .paused:
            togglePause()
        case .ready:
            model.phase = .playing
        case .intermission:
            if intermissionTime > 0.35 { finishIntermission() }
        default:
            break
        }
    }

    public func togglePause() {
        if model.phase == .playing || model.phase == .ready {
            prevPhaseBeforePause = model.phase
            model.phase = .paused
        } else if model.phase == .paused {
            model.phase = prevPhaseBeforePause
        }
    }

    private func clearProjectiles() {
        for s in activeShots { s.node.removeFromParent() }
        activeShots.removeAll()
        explosionQueue.removeAll()
    }

    // MARK: - Touch / Pointer Direct Control (iPhone, iPad, Mac)

    #if os(iOS)
    public override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard let t = touches.first else { return }
        if model.phase == .ready {
            model.phase = .playing
            return
        }
        if model.phase == .intermission && intermissionTime > 0.35 {
            finishIntermission()
            return
        }
        applyPointerX(t.location(in: self).x)
    }

    public override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard let t = touches.first else { return }
        applyPointerX(t.location(in: self).x)
    }
    #elseif os(macOS)
    public override func mouseDown(with event: NSEvent) {
        if model.phase == .ready {
            model.phase = .playing
            return
        }
        if model.phase == .intermission && intermissionTime > 0.35 {
            finishIntermission()
            return
        }
        applyPointerX(event.location(in: self).x)
    }

    public override func mouseDragged(with event: NSEvent) {
        applyPointerX(event.location(in: self).x)
    }

    public override func keyDown(with event: NSEvent) {
        switch event.keyCode {
        case 123, 0: input.keyLeft = true; model.inputModeLabel = "KEYBOARD"
        case 124, 2: input.keyRight = true; model.inputModeLabel = "KEYBOARD"
        case 49, 36: handleAction()
        case 35, 53: togglePause()
        case 46:
            model.isMuted.toggle()
            SoundEngine.shared.isMuted = model.isMuted
        default: break
        }
    }

    public override func keyUp(with event: NSEvent) {
        switch event.keyCode {
        case 123, 0: input.keyLeft = false
        case 124, 2: input.keyRight = false
        default: break
        }
    }
    #endif

    private func applyPointerX(_ x: CGFloat) {
        let span = max(1, playRight - playLeft)
        let norm = max(0, min(1, (x - playLeft) / span))
        barrelNorm = norm
        model.helmNorm = norm
    }

    // MARK: - Main Frame Loop

    public override func update(_ currentTime: TimeInterval) {
        let dt = lastUpdateTime == 0 ? 0.016 : min(0.05, max(0.001, currentTime - lastUpdateTime))
        lastUpdateTime = currentTime
        let cdt = CGFloat(dt)

        // Camera shake decay
        if shakeTime > 0 {
            shakeTime = max(0, shakeTime - cdt)
            let mag = shakeIntensity * (shakeTime / 0.45)
            worldNode.position = CGPoint(x: CGFloat.random(in: -mag...mag), y: CGFloat.random(in: -mag...mag))
        } else {
            worldNode.position = .zero
        }

        // Sync SwiftUI Helm Slider & GameController / Keyboard
        if model.phase != .paused {
            barrelNorm = model.helmNorm
            barrelNorm = input.poll(dt: cdt, currentNorm: barrelNorm)

            let halfW = currentBarrelWidth() / 2
            let minX = playLeft + halfW
            let maxX = max(minX + 1, playRight - halfW)
            let curX = minX + barrelNorm * (maxX - minX)
            let velX = (curX - barrelPrevX) / max(0.001, cdt)
            barrelPrevX = curX

            let targetTilt = max(-0.07, min(0.07, -velX / 12000))
            barrelTilt += (targetTilt - barrelTilt) * min(1, cdt * 14)

            for i in 0..<3 where barrelBounce[i] > 0 {
                barrelBounce[i] = max(0, barrelBounce[i] - cdt * 5.5)
            }
            positionBarrels()
        }

        switch model.phase {
        case .title:
            captainAnimTime += cdt * 4
            captainNormX += captainDir * 0.18 * cdt
            if captainNormX <= 0.06 { captainNormX = 0.06; captainDir = 1 }
            if captainNormX >= 0.94 { captainNormX = 0.94; captainDir = -1 }
            positionCaptain()

        case .ready:
            captainAnimTime += cdt * 2.4
            positionCaptain()

        case .intermission:
            updateIntermission(dt: dt)

        case .exploding:
            updateExplosions(dt: dt)

        case .playing:
            updateGameplay(dt: dt)

        case .paused, .gameOver:
            break
        }
    }

    private func updateGameplay(dt: TimeInterval) {
        let cdt = CGFloat(dt)
        let spec = kWaveTable[waveIndex]

        // 1. Captain Blackpowder pacing & erratic direction reversals
        captainAnimTime += cdt * (spec.captainSpeedNorm * 14)
        if captainThrowAnim > 0 { captainThrowAnim = max(0, captainThrowAnim - cdt * 5) }

        captainNormX += captainDir * spec.captainSpeedNorm * cdt
        if captainNormX <= 0.05 {
            captainNormX = 0.05
            captainDir = 1
            captainTurnCooldown = 0.22
        } else if captainNormX >= 0.95 {
            captainNormX = 0.95
            captainDir = -1
            captainTurnCooldown = 0.22
        } else {
            captainTurnCooldown -= dt
            if captainTurnCooldown <= 0 && Double.random(in: 0...1) < spec.turnChance * dt {
                captainDir *= -1
                captainTurnCooldown = 0.28 + Double.random(in: 0...0.25)
            }
        }
        positionCaptain()

        // 2. Spawn flaming cannonballs
        if model.shotsRemaining > 0 {
            dropTimer -= dt
            if dropTimer <= 0 {
                spawnCannonball(spec: spec)
                model.shotsRemaining -= 1
                captainThrowAnim = 1.0
                SoundEngine.shared.playShotDrop(wave: spec.group)
                dropTimer = spec.dropInterval * Double.random(in: 0.9...1.1)
            }
        }

        // 3. Move cannonballs & check catches against stacked barrels
        let barrelX = barrelNodes.first?.position.x ?? (size.width / 2)
        let catchHalfW = currentBarrelWidth() * 0.56
        let barrelHalfH = (barrelNodes.first?.size.height ?? 44) * 0.5

        for i in stride(from: activeShots.count - 1, through: 0, by: -1) {
            activeShots[i].node.position.y -= activeShots[i].vy * cdt
            activeShots[i].flamePhase += cdt * 16
            let fl = activeShots[i].flamePhase
            activeShots[i].node.xScale = 1.0 + sin(fl) * 0.05
            activeShots[i].node.yScale = 1.0 + cos(fl * 1.2) * 0.07

            let pos = activeShots[i].node.position

            var caught = false
            for slot in stride(from: model.barrelsCount - 1, through: 0, by: -1) {
                let by = barrelCenterY(slot: slot)
                if pos.y <= by + barrelHalfH + 10 && pos.y >= by - barrelHalfH && abs(pos.x - barrelX) <= catchHalfW {
                    caught = true
                    barrelBounce[slot] = 1.0
                    streak += 1
                    model.totalCaught += 1
                    spawnSplash(at: CGPoint(x: pos.x, y: by + barrelHalfH * 0.4))
                    SoundEngine.shared.playCatch(streak: streak, wave: spec.group)
                    addScore(activeShots[i].pts, at: CGPoint(x: pos.x, y: by + barrelHalfH + 10))
                    activeShots[i].node.removeFromParent()
                    activeShots.remove(at: i)
                    break
                }
            }
            if caught { continue }

            if pos.y <= groundY + 12 {
                triggerMiss(missedIndex: i)
                return
            }
        }

        // 4. Wave cleared check + Pac-Man style Intermission triggers
        if model.shotsRemaining == 0 && activeShots.isEmpty {
            SoundEngine.shared.playWaveClear()
            wavesCleared += 1
            let clearedGroup = spec.group
            let nextWave = min(kWaveTable.count - 1, waveIndex + 1)
            model.showToast(
                nextWave > waveIndex
                    ? String(localized: "WAVE \(kWaveTable[nextWave].group) — FASTER BROADSIDE!")
                    : String(localized: "MAX SPEED WAVE CLEARED!")
            )
            prepareWave(nextWave)
            dropTimer = 0.85

            if clearedGroup == 2 && wavesCleared == 2 {
                startIntermission(act: 1, returnPhase: .playing)
            } else if clearedGroup == 5 && wavesCleared == 5 {
                startIntermission(act: 2, returnPhase: .playing)
            } else if wavesCleared >= 8 && (wavesCleared - 8) % 4 == 0 {
                startIntermission(act: 3, returnPhase: .playing)
            }
        }
    }

    private func spawnCannonball(spec: WaveSpec) {
        let node = SKSpriteNode(texture: texCannonball)
        let bw: CGFloat = isPortrait ? size.width * 0.082 : min(size.width * 0.044, 44)
        let ratio = (texCannonball?.size().height ?? 430) / max(1, (texCannonball?.size().width ?? 190))
        node.size = CGSize(width: bw, height: bw * ratio)
        node.anchorPoint = CGPoint(x: 0.5, y: 0.25)
        node.position = CGPoint(x: captainNode.position.x + captainDir * 10, y: deckY - 6)
        projectilesLayer.addChild(node)

        let fallSpeed = (deckY - groundY) * spec.fallSpeedNorm
        activeShots.append(ActiveShot(node: node, vy: fallSpeed, pts: spec.pts, flamePhase: CGFloat.random(in: 0...6.28)))
    }

    private func addScore(_ pts: Int, at point: CGPoint) {
        model.score = min(999_999, model.score + pts)
        model.updateHighScoreIfNeeded()

        let lbl = SKLabelNode(fontNamed: "AvenirNext-Heavy")
        lbl.text = "+\(pts)"
        lbl.fontSize = 18
        lbl.fontColor = SKColor(red: 1.0, green: 0.94, blue: 0.54, alpha: 1)
        lbl.position = point
        effectsLayer.addChild(lbl)
        lbl.run(.sequence([
            .group([.moveBy(x: 0, y: 38, duration: 0.65), .fadeOut(withDuration: 0.65)]),
            .removeFromParent()
        ]))

        while model.score >= nextBonusBarrelScore {
            nextBonusBarrelScore += 1000
            if model.barrelsCount < 3 {
                model.barrelsCount += 1
                SoundEngine.shared.playExtraBarrel()
                model.showToast(String(localized: "EXTRA WATER BARREL EARNED!"))
            }
        }

        if !awardedMasterGunner && model.score >= 3000 {
            awardedMasterGunner = true
            SoundEngine.shared.playMilestone()
            model.showToast(String(localized: "MASTER GUNNER RANK! (3,000 PTS)"))
            GameCenterManager.shared.unlockAchievement(GameCenterManager.achievementMasterGunnerID)
        }

        if !awardedShock && model.score >= 10000 {
            awardedShock = true
            SoundEngine.shared.playMilestone()
            model.showToast(String(localized: "10,000 PTS! CAPTAIN BLACKPOWDER IS SHOCKED!"))
            GameCenterManager.shared.unlockAchievement(GameCenterManager.achievementShockCaptainID)
        }
    }

    private func triggerMiss(missedIndex: Int) {
        model.phase = .exploding
        streak = 0
        laughedThisMiss = false

        let missedPos = activeShots[missedIndex].node.position
        spawnExplosion(at: CGPoint(x: missedPos.x, y: groundY + 14), scale: 1.35)
        SoundEngine.shared.playExplosion(isPrimary: true)
        shakeTime = 0.45
        shakeIntensity = 12

        explosionQueue = activeShots.enumerated()
            .filter { $0.offset != missedIndex }
            .map { $0.element.node.position }
            .sorted { $0.y < $1.y }

        for s in activeShots { s.node.removeFromParent() }
        activeShots.removeAll()
        explosionTimer = 0.13
        explosionFinishTimer = 0.72
    }

    private func updateExplosions(dt: TimeInterval) {
        if !explosionQueue.isEmpty {
            explosionTimer -= dt
            if explosionTimer <= 0 {
                let pt = explosionQueue.removeFirst()
                spawnExplosion(at: pt, scale: 1.0)
                SoundEngine.shared.playExplosion(isPrimary: false)
                shakeTime = 0.2
                shakeIntensity = 7
                explosionTimer = 0.11
            }
        } else {
            explosionFinishTimer -= dt
            if explosionFinishTimer <= 0.45 && !laughedThisMiss {
                laughedThisMiss = true
                SoundEngine.shared.playCaptainLaugh()
            }
            if explosionFinishTimer <= 0 {
                model.barrelsCount -= 1
                if model.barrelsCount <= 0 {
                    model.phase = .gameOver
                    SoundEngine.shared.playGameOver()
                    model.recordFinalScore()
                    GameCenterManager.shared.submitScore(model.score, captainMode: model.captainMode)
                } else {
                    prepareWave(max(0, waveIndex - 1))
                    model.phase = .ready
                }
            }
        }
    }

    // MARK: - Particle Effects

    private func spawnSplash(at pt: CGPoint) {
        for i in 0..<14 {
            let dot = SKShapeNode(circleOfRadius: CGFloat.random(in: 2.5...5.0))
            dot.fillColor = i % 3 == 0 ? .white : SKColor(red: 0.22, green: 0.74, blue: 0.97, alpha: 1)
            dot.strokeColor = .clear
            dot.position = pt
            effectsLayer.addChild(dot)
            let dx = CGFloat.random(in: -70...70)
            let dy = CGFloat.random(in: 45...110)
            dot.run(.sequence([
                .group([
                    .moveBy(x: dx, y: dy, duration: 0.24),
                    .sequence([.wait(forDuration: 0.18), .fadeOut(withDuration: 0.24)])
                ]),
                .removeFromParent()
            ]))
        }
    }

    private func spawnExplosion(at pt: CGPoint, scale: CGFloat) {
        let ring = SKShapeNode(circleOfRadius: 12)
        ring.strokeColor = SKColor(red: 0.98, green: 0.58, blue: 0.24, alpha: 0.9)
        ring.lineWidth = 4
        ring.fillColor = .clear
        ring.position = pt
        effectsLayer.addChild(ring)
        ring.run(.sequence([
            .group([.scale(to: 6.5 * scale, duration: 0.36), .fadeOut(withDuration: 0.36)]),
            .removeFromParent()
        ]))

        let colors: [SKColor] = [.white, .yellow, .orange, .red]
        for _ in 0..<22 {
            let spark = SKShapeNode(circleOfRadius: CGFloat.random(in: 3...7) * scale)
            spark.fillColor = colors.randomElement() ?? .orange
            spark.strokeColor = .clear
            spark.position = pt
            effectsLayer.addChild(spark)
            let ang = CGFloat.random(in: 0...(2 * .pi))
            let dist = CGFloat.random(in: 40...140) * scale
            spark.run(.sequence([
                .group([
                    .moveBy(x: cos(ang) * dist, y: sin(ang) * dist, duration: 0.42),
                    .fadeOut(withDuration: 0.42)
                ]),
                .removeFromParent()
            ]))
        }
    }

    // MARK: - Intermission Theater (Acts I, II, III)

    public func startIntermission(act: Int, returnPhase: GamePhase) {
        intermissionAct = act
        intermissionTime = 0
        intermissionDuration = act == 3 ? 5.2 : 4.8
        intermissionReturnPhase = returnPhase
        intermissionCues.removeAll()
        model.phase = .intermission

        let titles: [Int: String] = [
            1: String(localized: "INTERMISSION — ACT I: THE GIANT CANNONBALL"),
            2: String(localized: "INTERMISSION — ACT II: GEYSER BACKFIRE"),
            3: String(localized: "INTERMISSION — ACT III: HOT FOOT!")
        ]
        imTitleLabel.text = titles[act] ?? String(localized: "INTERMISSION")
        intermissionLayer.isHidden = false
        captainNode.isHidden = true
        barrelsLayer.isHidden = true
        projectilesLayer.isHidden = true

        SoundEngine.shared.playIntermissionFanfare()
    }

    private func finishIntermission() {
        intermissionLayer.isHidden = true
        captainNode.isHidden = false
        barrelsLayer.isHidden = false
        projectilesLayer.isHidden = false
        model.phase = intermissionReturnPhase
        if model.phase == .playing { dropTimer = 0.7 }
    }

    private func setSpeechBubble(_ text: String?, at pt: CGPoint) {
        imBubbleNode.removeAllChildren()
        guard let text else { return }
        let lbl = SKLabelNode(fontNamed: "AvenirNext-Heavy")
        lbl.text = text
        lbl.fontSize = isPortrait ? 14 : 17
        lbl.fontColor = SKColor(red: 0.11, green: 0.06, blue: 0.03, alpha: 1)
        lbl.verticalAlignmentMode = .center
        lbl.horizontalAlignmentMode = .center

        let w = lbl.frame.width + 26
        let h: CGFloat = 30
        let bg = SKShapeNode(rectOf: CGSize(width: w, height: h), cornerRadius: 12)
        bg.fillColor = SKColor(red: 1.0, green: 0.98, blue: 0.92, alpha: 1)
        bg.strokeColor = SKColor(red: 0.78, green: 0.35, blue: 0.08, alpha: 1)
        bg.lineWidth = 2.5

        imBubbleNode.addChild(bg)
        imBubbleNode.addChild(lbl)
        imBubbleNode.position = pt
    }

    private func updateIntermission(dt: TimeInterval) {
        intermissionTime += dt
        let t = CGFloat(intermissionTime)
        let stageY = size.height * 0.24

        let capH = min(size.height * 0.20, 130)
        let capW = ((texCaptain?.size().width ?? 379) / max(1, (texCaptain?.size().height ?? 504))) * capH
        imCaptainNode.size = CGSize(width: capW, height: capH)
        imCaptainNode.zRotation = 0
        imCaptainNode.xScale = 1
        imCaptainNode.isHidden = false
        imBallNode.isHidden = true
        imBarrelNode.isHidden = true
        imGeyserNode.path = nil
        setSpeechBubble(nil, at: .zero)

        let ballRatio = (texCannonball?.size().height ?? 430) / max(1, (texCannonball?.size().width ?? 190))
        let barrelRatio = (texBarrel?.size().height ?? 406) / max(1, (texBarrel?.size().width ?? 320))

        if intermissionAct == 1 {
            if t > 0.9 && !intermissionCues.contains("laugh") {
                intermissionCues.insert("laugh")
                SoundEngine.shared.playCaptainLaugh()
            }
            if t > 2.2 && !intermissionCues.contains("rumble") {
                intermissionCues.insert("rumble")
                SoundEngine.shared.playExplosion(isPrimary: false)
                shakeTime = 1.4
                shakeIntensity = 5
            }

            if t < 2.2 {
                let p = t / 2.05
                let cx = -60 + p * (size.width + 130)
                let bob = abs(sin(t * 11)) * 7
                imCaptainNode.position = CGPoint(x: cx, y: stageY + capH / 2 + bob)

                imBallNode.isHidden = false
                let bw: CGFloat = 38
                imBallNode.size = CGSize(width: bw, height: bw * ballRatio)
                imBallNode.zRotation = 0
                imBallNode.position = CGPoint(x: cx + 26, y: stageY + capH + abs(sin(t * 7.5)) * 55)

                if t > 0.5 && t < 1.7 {
                    setSpeechBubble(String(localized: "HAR HAR!"), at: CGPoint(x: cx, y: stageY + capH + 34))
                }
            } else {
                let p = (t - 2.2) / 2.35
                let cx = size.width + 50 - p * (size.width + 260)
                let bx = size.width + 220 - p * (size.width + 320)
                let bob = abs(sin(t * 22)) * 10
                imCaptainNode.xScale = -1
                imCaptainNode.zRotation = 0.12
                imCaptainNode.position = CGPoint(x: cx, y: stageY + capH / 2 + bob)

                imBallNode.isHidden = false
                let bw = min(size.width * 0.28, 190)
                imBallNode.size = CGSize(width: bw, height: bw * ballRatio)
                imBallNode.position = CGPoint(x: bx, y: stageY + bw * 0.5)
                imBallNode.zRotation = t * 4.5

                if t > 2.4 && t < 4.2 {
                    setSpeechBubble(String(localized: "ABANDON SHIP!"), at: CGPoint(x: cx, y: stageY + capH + 38))
                }
            }
        } else if intermissionAct == 2 {
            let barrelX = size.width * 0.66
            let bw = min(size.width * 0.22, 120)
            let bh = bw * barrelRatio * 0.72
            imBarrelNode.isHidden = false
            imBarrelNode.size = CGSize(width: bw, height: bh)
            imBarrelNode.position = CGPoint(x: barrelX, y: stageY + bh / 2)

            if t > 1.45 && !intermissionCues.contains("boing") {
                intermissionCues.insert("boing")
                SoundEngine.shared.playBoing()
            }
            if t > 2.15 && !intermissionCues.contains("geyser") {
                intermissionCues.insert("geyser")
                SoundEngine.shared.playGeyserSplash()
                SoundEngine.shared.playSlideWhistle(up: true)
                shakeTime = 0.45
                shakeIntensity = 6
            }

            var cx = size.width * 0.42
            var cy = stageY + capH / 2
            var rot: CGFloat = 0

            if t < 1.45 {
                let p = t / 1.45
                cx = -50 + p * (size.width * 0.45)
                cy = stageY + capH / 2 + abs(sin(t * 9)) * 6
            } else if t < 2.15 {
                let p = (t - 1.45) / 0.7
                cx = size.width * 0.40 + p * (size.width * 0.14)
                cy = stageY + capH / 2 + sin(p * .pi) * 28
                rot = -sin(p * .pi) * 0.32
                setSpeechBubble(String(localized: "WHOA!"), at: CGPoint(x: cx, y: cy + capH * 0.68))
            } else if t < 3.65 {
                let p = (t - 2.15) / 1.5
                cx = size.width * 0.56
                cy = stageY + capH / 2 + 115 + sin(p * .pi) * 85
                rot = -(t - 2.15) * 9.5

                let path = CGMutablePath()
                path.move(to: CGPoint(x: barrelX, y: stageY + bh * 0.8))
                path.addQuadCurve(to: CGPoint(x: cx, y: cy - 20), control: CGPoint(x: barrelX - 16, y: stageY + 130))
                imGeyserNode.path = path
                imGeyserNode.lineWidth = 28 + sin(t * 24) * 5
                setSpeechBubble(String(localized: "GLUB GLUB!"), at: CGPoint(x: cx, y: cy + capH * 0.65))
            } else {
                cx = size.width * 0.54
                cy = stageY + capH / 2
                rot = sin((t - 3.65) * 18) * 0.14
            }

            imCaptainNode.position = CGPoint(x: cx, y: cy)
            imCaptainNode.zRotation = rot

            if t < 2.18 {
                imBallNode.isHidden = false
                let sbw: CGFloat = 38
                imBallNode.size = CGSize(width: sbw, height: sbw * ballRatio)
                if t < 1.45 {
                    imBallNode.position = CGPoint(x: cx + 28, y: cy + 16)
                } else {
                    let ap = (t - 1.45) / 0.72
                    let bx = (size.width * 0.44) + ap * (barrelX - size.width * 0.44)
                    let by = stageY + 75 + sin(ap * .pi) * 165
                    imBallNode.position = CGPoint(x: bx, y: by)
                }
            }
        } else if intermissionAct == 3 {
            let barrelX = size.width * 0.76
            let bw = min(size.width * 0.24, 128)
            let bh = bw * barrelRatio * 0.76
            imBarrelNode.isHidden = false
            imBarrelNode.size = CGSize(width: bw, height: bh)
            imBarrelNode.position = CGPoint(x: barrelX, y: stageY + bh / 2)
            imBarrelNode.zRotation = t >= 3.5 ? sin((t - 3.5) * 14) * exp(-(t - 3.5) * 1.4) * 0.14 : 0

            if t > 1.15 && !intermissionCues.contains("drop") {
                intermissionCues.insert("drop")
                SoundEngine.shared.playExplosion(isPrimary: false)
                SoundEngine.shared.playBoing()
            }
            if t > 1.65 && !intermissionCues.contains("h1") { intermissionCues.insert("h1"); SoundEngine.shared.playBoing() }
            if t > 2.15 && !intermissionCues.contains("h2") { intermissionCues.insert("h2"); SoundEngine.shared.playBoing() }
            if t > 2.65 && !intermissionCues.contains("h3") { intermissionCues.insert("h3"); SoundEngine.shared.playBoing() }
            if t > 3.50 && !intermissionCues.contains("splash") {
                intermissionCues.insert("splash")
                SoundEngine.shared.playGeyserSplash()
                spawnSplash(at: CGPoint(x: barrelX, y: stageY + bh))
            }

            if t < 3.52 {
                var cx = size.width * 0.25
                var cy = stageY + capH / 2
                var rot: CGFloat = 0

                if t < 1.15 {
                    let p = t / 1.15
                    cx = -50 + p * (size.width * 0.25 + 50)
                    cy = stageY + capH / 2 + abs(sin(t * 10)) * 6
                } else if t < 3.05 {
                    let p = (t - 1.15) / 1.9
                    cx = size.width * 0.25 + p * (size.width * 0.37)
                    cy = stageY + capH / 2 + abs(sin(p * .pi * 4)) * 72
                    rot = sin(p * .pi * 8) * 0.18
                } else {
                    let dp = (t - 3.05) / 0.47
                    cx = size.width * 0.62 + dp * (barrelX - size.width * 0.62)
                    cy = stageY + capH / 2 + sin(dp * .pi) * 150
                    rot = -dp * .pi * 0.9
                }

                imCaptainNode.position = CGPoint(x: cx, y: cy)
                imCaptainNode.zRotation = rot

                if t < 1.45 {
                    imBallNode.isHidden = false
                    let sbw: CGFloat = 36
                    imBallNode.size = CGSize(width: sbw, height: sbw * ballRatio)
                    imBallNode.position = t < 0.95 ? CGPoint(x: cx + 28, y: cy + 16) : CGPoint(x: size.width * 0.25, y: stageY + 18)
                }

                if t >= 1.15 && t < 1.9 {
                    setSpeechBubble(String(localized: "YOWCH!"), at: CGPoint(x: cx, y: cy + capH * 0.72))
                } else if t >= 1.9 && t < 3.05 {
                    setSpeechBubble(String(localized: "HOT! HOT! HOT!"), at: CGPoint(x: cx, y: cy + capH * 0.72))
                }
            } else {
                imCaptainNode.isHidden = true
                if t > 3.7 {
                    setSpeechBubble(String(localized: "AAAHH..."), at: CGPoint(x: barrelX, y: stageY + bh + 44))
                }
            }
        }

        if intermissionTime >= intermissionDuration {
            finishIntermission()
        }
    }
}
