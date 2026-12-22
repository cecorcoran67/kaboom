import Foundation
import AVFoundation

/// Native procedural AVAudioEngine synthesizer for Cannonball Cove.
/// Runs identically on iOS, iPadOS, macOS, and tvOS with zero external audio files.
public final class SoundEngine: @unchecked Sendable {
    public static let shared = SoundEngine()

    private let engine = AVAudioEngine()
    private let sampleRate: Double = 44_100
    private let format: AVAudioFormat
    private var players: [AVAudioPlayerNode] = []
    private var nextPlayerIndex = 0
    private var isStarted = false
    public var isMuted: Bool = false

    private init() {
        self.format = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 1)!
        setupAudioSessionIfNeeded()
        for _ in 0..<8 {
            let player = AVAudioPlayerNode()
            engine.attach(player)
            engine.connect(player, to: engine.mainMixerNode, format: format)
            players.append(player)
        }
        startEngineIfNeeded()
    }

    private func setupAudioSessionIfNeeded() {
        #if os(iOS) || os(tvOS)
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.ambient, mode: .default, options: [.mixWithOthers])
        try? session.setActive(true)
        #endif
    }

    private func startEngineIfNeeded() {
        guard !isStarted else { return }
        do {
            try engine.start()
            isStarted = true
        } catch {
            // Audio engine unavailable in headless/simulator environments without audio hardware
        }
    }

    private func playBuffer(_ samples: [Float]) {
        guard !isMuted else { return }
        if !isStarted { startEngineIfNeeded() }
        guard isStarted, !players.isEmpty else { return }

        guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(samples.count)) else {
            return
        }
        buffer.frameLength = AVAudioFrameCount(samples.count)
        if let ch = buffer.floatChannelData?[0] {
            for i in 0..<samples.count {
                ch[i] = samples[i]
            }
        }

        let player = players[nextPlayerIndex]
        nextPlayerIndex = (nextPlayerIndex + 1) % players.count
        player.stop()
        player.scheduleBuffer(buffer, at: nil, options: [], completionHandler: nil)
        player.play()
    }

    private func synth(duration: Double, generator: (Double, Double) -> Float) -> [Float] {
        let count = max(1, Int(duration * sampleRate))
        var out = [Float](repeating: 0, count: count)
        for i in 0..<count {
            let t = Double(i) / sampleRate
            let p = t / duration
            out[i] = generator(t, p)
        }
        return out
    }

    public func playShotDrop(wave: Int) {
        let base = 195.0 + Double(wave) * 22.0
        var phase = 0.0
        let samples = synth(duration: 0.09) { _, p in
            let freq = base * (1.45 - 0.85 * p)
            phase += 2.0 * .pi * freq / self.sampleRate
            let env = Float(1.0 - p)
            return Float(sin(phase)) * env * 0.22
        }
        playBuffer(samples)
    }

    public func playCatch(streak: Int, wave: Int) {
        let step = Double(min(14, streak % 16))
        let freq = 392.0 * pow(1.045, step) + Double(wave) * 12.0
        var phase = 0.0
        let samples = synth(duration: 0.16) { _, p in
            let f = freq * (0.8 + 0.35 * min(1.0, p * 3.0))
            phase += 2.0 * .pi * f / self.sampleRate
            let tone = Float(sin(phase)) * Float(exp(-p * 4.0)) * 0.25
            let splash = Float.random(in: -1...1) * Float(exp(-p * 6.5)) * 0.18
            return tone + splash
        }
        playBuffer(samples)
    }

    public func playExplosion(isPrimary: Bool) {
        let dur = isPrimary ? 0.52 : 0.30
        var phase = 0.0
        var lp: Float = 0
        let samples = synth(duration: dur) { _, p in
            let freq = (isPrimary ? 110.0 : 90.0) * exp(-p * 1.8)
            phase += 2.0 * .pi * freq / self.sampleRate
            let sub = Float(sin(phase)) * Float(exp(-p * 3.0)) * (isPrimary ? 0.42 : 0.28)
            let noise = Float.random(in: -1...1)
            lp = lp * 0.86 + noise * 0.14
            let roar = lp * Float(exp(-p * 3.2)) * (isPrimary ? 0.65 : 0.42)
            return max(-0.95, min(0.95, sub + roar))
        }
        playBuffer(samples)
    }

    public func playCaptainLaugh() {
        playArpeggio([360, 310, 340, 275, 310, 230], step: 0.085, amp: 0.18)
    }

    public func playWaveClear() {
        playArpeggio([523.25, 659.25, 783.99, 1046.5], step: 0.075, amp: 0.2)
    }

    public func playExtraBarrel() {
        playArpeggio([587.33, 739.99, 880.0, 1174.66], step: 0.08, amp: 0.22)
    }

    public func playMilestone() {
        playArpeggio([523.25, 659.25, 783.99, 1046.5, 1318.5], step: 0.08, amp: 0.24)
    }

    public func playGameOver() {
        playArpeggio([392.0, 349.23, 311.13, 261.63], step: 0.16, amp: 0.22)
    }

    public func playIntermissionFanfare() {
        playArpeggio([392.0, 493.88, 587.33, 659.25, 587.33, 783.99], step: 0.085, amp: 0.2)
    }

    public func playBoing() {
        var phase = 0.0
        let samples = synth(duration: 0.24) { _, p in
            let freq = 160.0 + 340.0 * sin(p * .pi)
            phase += 2.0 * .pi * freq / self.sampleRate
            return Float(sin(phase)) * Float(1.0 - p) * 0.25
        }
        playBuffer(samples)
    }

    public func playSlideWhistle(up: Bool) {
        var phase = 0.0
        let samples = synth(duration: 0.36) { _, p in
            let freq = up ? (320.0 + 920.0 * p) : (1220.0 - 920.0 * p)
            phase += 2.0 * .pi * freq / self.sampleRate
            return Float(sin(phase)) * Float(sin(p * .pi)) * 0.2
        }
        playBuffer(samples)
    }

    public func playGeyserSplash() {
        var lp: Float = 0
        let samples = synth(duration: 0.85) { _, p in
            let n = Float.random(in: -1...1)
            lp = lp * 0.72 + n * 0.28
            let env = Float(sin(min(1.0, p * 4.0) * .pi * 0.5) * exp(-p * 2.2))
            return lp * env * 0.55
        }
        playBuffer(samples)
    }

    private func playArpeggio(_ freqs: [Double], step: Double, amp: Float) {
        let totalDur = Double(freqs.count) * step + 0.08
        let totalSamples = Int(totalDur * sampleRate)
        var out = [Float](repeating: 0, count: totalSamples)

        for (idx, f) in freqs.enumerated() {
            let start = Int(Double(idx) * step * sampleRate)
            let len = Int(step * 1.45 * sampleRate)
            for i in 0..<len where start + i < totalSamples {
                let t = Double(i) / sampleRate
                let p = Double(i) / Double(len)
                let env = Float(sin(min(1.0, p * 6.0) * .pi * 0.5) * exp(-p * 3.2))
                out[start + i] += Float(sin(2.0 * .pi * f * t)) * env * amp
            }
        }
        playBuffer(out)
    }
}
