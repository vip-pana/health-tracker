import AVFoundation
import Capacitor

/*
  Timer beeps played natively (lib/sound.ts calls `TimerSound.beep` inside the app). While they play,
  the audio session is `.playback` with `.duckOthers`: music from other apps (Spotify, Music…) drops
  in volume and comes back a moment after the last beep. `.playback` also plays through the silent
  switch: a workout timer must be heard.
*/
@objc(TimerSoundPlugin)
public class TimerSoundPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TimerSoundPlugin"
    public let jsName = "TimerSound"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "beep", returnType: CAPPluginReturnPromise)
    ]

    private let engine = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private let format = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 1)!
    private var release: DispatchWorkItem?
    // How long other apps stay quieter after the last beep (the countdown beeps once a second).
    private let holdSeconds = 1.5

    override public func load() {
        engine.attach(player)
        engine.connect(player, to: engine.mainMixerNode, format: format)
    }

    @objc func beep(_ call: CAPPluginCall) {
        let freq = call.getDouble("freq") ?? 880
        let seconds = call.getDouble("seconds") ?? 0.12
        let volume = Float(call.getDouble("volume") ?? 0.9)
        DispatchQueue.main.async {
            do {
                try self.duck()
                if !self.engine.isRunning { try self.engine.start() }
                self.player.scheduleBuffer(self.tone(freq: freq, seconds: seconds, volume: volume), at: nil, options: .interrupts)
                if !self.player.isPlaying { self.player.play() }
                self.scheduleRelease(after: seconds + self.holdSeconds)
                call.resolve()
            } catch {
                call.reject("beep failed: \(error.localizedDescription)")
            }
        }
    }

    private func duck() throws {
        release?.cancel()
        let session = AVAudioSession.sharedInstance()
        if session.category != .playback || !session.categoryOptions.contains(.duckOthers) {
            try session.setCategory(.playback, mode: .default, options: [.duckOthers])
        }
        try session.setActive(true)
    }

    private func scheduleRelease(after seconds: Double) {
        let work = DispatchWorkItem { [weak self] in
            guard let self else { return }
            self.player.stop()
            self.engine.stop()
            // Deactivating with notifyOthers brings the other apps' volume back up.
            let session = AVAudioSession.sharedInstance()
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            // Back to the default, so other sounds of the page (exercise videos) don't lower the music.
            try? session.setCategory(.ambient)
        }
        release = work
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: work)
    }

    // A beep with a quick attack and an exponential decay (no clicks), with a soft octave on top so
    // it carries over music better than a plain sine.
    private func tone(freq: Double, seconds: Double, volume: Float) -> AVAudioPCMBuffer {
        let rate = format.sampleRate
        let frames = AVAudioFrameCount(rate * (seconds + 0.02))
        let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames)!
        buffer.frameLength = frames
        let out = buffer.floatChannelData![0]
        let attack = 0.01
        for i in 0..<Int(frames) {
            let t = Double(i) / rate
            let envelope = t < attack ? t / attack : max(0, pow(0.0001, (t - attack) / max(seconds - attack, 0.001)))
            let wave = 0.8 * sin(2 * .pi * freq * t) + 0.2 * sin(4 * .pi * freq * t)
            out[i] = Float(wave * envelope) * volume
        }
        return buffer
    }
}
