import SwiftUI

@main
struct CannonballCoveApp: App {
    @StateObject private var model = GameModel()

    var body: some Scene {
        WindowGroup {
            ContentView(model: model)
                .preferredColorScheme(.dark)
                .onAppear {
                    GameCenterManager.shared.authenticate()
                }
        }
        #if os(macOS)
        .defaultSize(width: 1060, height: 780)
        #endif
    }
}
