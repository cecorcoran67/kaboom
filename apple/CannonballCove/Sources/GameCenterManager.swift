import Foundation
import GameKit

/// Manages Apple Game Center authentication, leaderboards (Sailor & Captain modes),
/// achievements (Master Gunner, Shock the Captain), and native leaderboard UI
/// across iOS, iPadOS, macOS, and tvOS.
@MainActor
public final class GameCenterManager: ObservableObject {
    public static let shared = GameCenterManager()

    // Configure these matching IDs in App Store Connect -> Game Center
    public static let leaderboardSailorID  = "com.cannonballcove.leaderboard.sailor"
    public static let leaderboardCaptainID = "com.cannonballcove.leaderboard.captain"
    public static let achievementMasterGunnerID = "com.cannonballcove.achievement.master_gunner"
    public static let achievementShockCaptainID = "com.cannonballcove.achievement.shock_captain"

    @Published public var isAuthenticated: Bool = false
    @Published public var playerDisplayName: String? = nil

    private init() {}

    public func authenticate() {
        GKLocalPlayer.local.authenticateHandler = { [weak self] viewController, error in
            Task { @MainActor in
                guard let self else { return }
                if let _ = viewController {
                    // System sign-in sheet available on iOS/macOS when needed
                    self.isAuthenticated = false
                    return
                }
                if error != nil {
                    self.isAuthenticated = false
                    self.playerDisplayName = nil
                    return
                }
                self.isAuthenticated = GKLocalPlayer.local.isAuthenticated
                self.playerDisplayName = self.isAuthenticated ? GKLocalPlayer.local.displayName : nil
                GKAccessPoint.shared.isActive = false
            }
        }
    }

    public func submitScore(_ score: Int, captainMode: Bool) {
        guard isAuthenticated, score > 0 else { return }
        let boardID = captainMode ? Self.leaderboardCaptainID : Self.leaderboardSailorID
        Task {
            try? await GKLeaderboard.submitScore(
                score,
                context: 0,
                player: GKLocalPlayer.local,
                leaderboardIDs: [boardID]
            )
        }
    }

    public func unlockAchievement(_ identifier: String) {
        guard isAuthenticated else { return }
        let achievement = GKAchievement(identifier: identifier)
        achievement.percentComplete = 100.0
        achievement.showsCompletionBanner = true
        Task {
            try? await GKAchievement.report([achievement])
        }
    }

    public func showLeaderboards() {
        guard isAuthenticated else { return }
        GKAccessPoint.shared.trigger(state: .leaderboards) {}
    }
}
