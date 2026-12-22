import Foundation
import Combine

public struct HighScoreEntry: Codable, Identifiable, Equatable {
    public let id: UUID
    public let score: Int
    public let wave: Int
    public let captainMode: Bool
    public let date: Date

    public init(id: UUID = UUID(), score: Int, wave: Int, captainMode: Bool, date: Date = Date()) {
        self.id = id
        self.score = score
        self.wave = wave
        self.captainMode = captainMode
        self.date = date
    }
}

public enum GamePhase: Equatable {
    case title
    case ready
    case playing
    case exploding
    case intermission
    case paused
    case gameOver
}

public struct WaveSpec {
    public let group: Int
    public let shots: Int
    public let pts: Int
    public let captainSpeedNorm: CGFloat // Normalized screen-widths per second
    public let dropInterval: TimeInterval
    public let fallSpeedNorm: CGFloat    // Normalized playfield-heights per second
    public let turnChance: Double
}

public let kWaveTable: [WaveSpec] = [
    WaveSpec(group: 1, shots: 10,  pts: 1, captainSpeedNorm: 0.25, dropInterval: 0.72, fallSpeedNorm: 0.42, turnChance: 0.9),
    WaveSpec(group: 2, shots: 20,  pts: 2, captainSpeedNorm: 0.33, dropInterval: 0.56, fallSpeedNorm: 0.49, turnChance: 1.2),
    WaveSpec(group: 3, shots: 30,  pts: 3, captainSpeedNorm: 0.42, dropInterval: 0.45, fallSpeedNorm: 0.57, turnChance: 1.5),
    WaveSpec(group: 4, shots: 40,  pts: 4, captainSpeedNorm: 0.51, dropInterval: 0.37, fallSpeedNorm: 0.65, turnChance: 1.8),
    WaveSpec(group: 5, shots: 50,  pts: 5, captainSpeedNorm: 0.60, dropInterval: 0.31, fallSpeedNorm: 0.73, turnChance: 2.1),
    WaveSpec(group: 6, shots: 75,  pts: 6, captainSpeedNorm: 0.69, dropInterval: 0.255, fallSpeedNorm: 0.81, turnChance: 2.5),
    WaveSpec(group: 7, shots: 100, pts: 7, captainSpeedNorm: 0.78, dropInterval: 0.21, fallSpeedNorm: 0.89, turnChance: 2.9),
    WaveSpec(group: 8, shots: 150, pts: 8, captainSpeedNorm: 0.88, dropInterval: 0.175, fallSpeedNorm: 0.98, turnChance: 3.3),
]

@MainActor
public final class GameModel: ObservableObject {
    @Published public var phase: GamePhase = .title
    @Published public var score: Int = 0
    @Published public var highScore: Int = UserDefaults.standard.integer(forKey: "cannonball_cove_high_score")
    @Published public var topScores: [HighScoreEntry] = []
    @Published public var waveGroup: Int = 1
    @Published public var shotsRemaining: Int = 10
    @Published public var totalShotsInWave: Int = 10
    @Published public var ptsPerShot: Int = 1
    @Published public var barrelsCount: Int = 3
    @Published public var totalCaught: Int = 0
    @Published public var maxWaveReached: Int = 1

    @Published public var captainMode: Bool = false // Narrow barrels challenge
    @Published public var isMuted: Bool = false
    @Published public var controllerName: String? = nil
    @Published public var inputModeLabel: String = "TOUCH / HELM"
    @Published public var toastMessage: String? = nil

    @Published public var helmNorm: CGFloat = 0.5

    // Callbacks wired by CannonballScene
    public var onStartNewGame: (() -> Void)?
    public var onTogglePause: (() -> Void)?
    public var onActionPressed: (() -> Void)?
    public var onDifficultyToggled: ((Bool) -> Void)?
    public var onMuteToggled: ((Bool) -> Void)?

    private var toastTask: Task<Void, Never>?
    private let highScoreKey = "cannonball_cove_high_score"
    private let topScoresKey = "cannonball_cove_top5_scores"

    public init() {
        syncHighScoreFromCloud()
        NotificationCenter.default.addObserver(
            forName: NSUbiquitousKeyValueStore.didChangeExternallyNotification,
            object: NSUbiquitousKeyValueStore.default,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in self?.syncHighScoreFromCloud() }
        }
        NSUbiquitousKeyValueStore.default.synchronize()
    }

    private func decodeScores(_ data: Data?) -> [HighScoreEntry] {
        guard let data, let list = try? JSONDecoder().decode([HighScoreEntry].self, from: data) else {
            return []
        }
        return list
    }

    private func persistTopScores(_ list: [HighScoreEntry]) {
        if let data = try? JSONEncoder().encode(list) {
            UserDefaults.standard.set(data, forKey: topScoresKey)
            NSUbiquitousKeyValueStore.default.set(data, forKey: topScoresKey)
        }
        if let best = list.first?.score, best > highScore {
            highScore = best
            UserDefaults.standard.set(best, forKey: highScoreKey)
            NSUbiquitousKeyValueStore.default.set(Int64(best), forKey: highScoreKey)
        }
        NSUbiquitousKeyValueStore.default.synchronize()
    }

    public func syncHighScoreFromCloud() {
        let localList = decodeScores(UserDefaults.standard.data(forKey: topScoresKey))
        let cloudList = decodeScores(NSUbiquitousKeyValueStore.default.data(forKey: topScoresKey))

        // Merge & deduplicate by ID, sort descending, keep Top 5
        var byID: [UUID: HighScoreEntry] = [:]
        for item in localList + cloudList {
            byID[item.id] = item
        }
        let merged = byID.values
            .sorted { $0.score != $1.score ? $0.score > $1.score : $0.date > $1.date }
            .prefix(5)
        topScores = Array(merged)

        let localBest = UserDefaults.standard.integer(forKey: highScoreKey)
        let cloudBest = Int(NSUbiquitousKeyValueStore.default.longLong(forKey: highScoreKey))
        let listBest = topScores.first?.score ?? 0
        let best = max(highScore, max(listBest, max(localBest, cloudBest)))
        if best != highScore {
            highScore = best
        }
        if best > localBest {
            UserDefaults.standard.set(best, forKey: highScoreKey)
        }
        if best > cloudBest {
            NSUbiquitousKeyValueStore.default.set(Int64(best), forKey: highScoreKey)
        }
        if !topScores.isEmpty && (localList != topScores || cloudList != topScores) {
            persistTopScores(topScores)
        }
    }

    public func recordFinalScore() {
        guard score > 0 else { return }
        let entry = HighScoreEntry(
            score: score,
            wave: maxWaveReached,
            captainMode: captainMode,
            date: Date()
        )
        var combined = topScores
        combined.append(entry)
        combined.sort { $0.score != $1.score ? $0.score > $1.score : $0.date > $1.date }
        topScores = Array(combined.prefix(5))
        persistTopScores(topScores)
    }

    public func updateHighScoreIfNeeded() {
        if score > highScore {
            highScore = score
            UserDefaults.standard.set(highScore, forKey: highScoreKey)
            NSUbiquitousKeyValueStore.default.set(Int64(highScore), forKey: highScoreKey)
            NSUbiquitousKeyValueStore.default.synchronize()
        }
    }

    public func showToast(_ text: String) {
        toastMessage = text
        toastTask?.cancel()
        toastTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(2.4))
            if !Task.isCancelled {
                self?.toastMessage = nil
            }
        }
    }
}
