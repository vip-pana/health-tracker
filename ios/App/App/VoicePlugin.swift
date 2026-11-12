import AVFoundation
import Capacitor
import Speech

/*
  Talking to the coach (lib/voice.ts calls `Voice` inside the app). Everything stays on the phone:
  - listening: Apple's speech recognizer, on-device only (`requiresOnDeviceRecognition`), so no audio
    leaves the device; where the language has no on-device model `available` says false and the page
    hides the microphone. Partial text arrives as `partial` events; recognition stops by itself after
    a pause (or on `stop`) and ends with one `result` event carrying the final text;
  - speaking: AVSpeechSynthesizer with the best installed voice of the language (premium/enhanced
    when the user downloaded one in Settings → Accessibility → Spoken Content). Sentences are queued
    as the reply streams in; `spoken` fires once the queue is empty.
  While listening the audio session is `.playAndRecord`, while speaking `.playback` + `.duckOthers`
  (music from other apps gets quieter, the silent switch does not mute the coach); afterwards it goes
  back to `.ambient`, like TimerSoundPlugin.
*/
@objc(VoicePlugin)
public class VoicePlugin: CAPPlugin, CAPBridgedPlugin, AVSpeechSynthesizerDelegate {
    public let identifier = "VoicePlugin"
    public let jsName = "Voice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "speak", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopSpeaking", returnType: CAPPluginReturnPromise),
    ]

    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var transcript = ""
    private var silence: DispatchWorkItem?
    private let synth = AVSpeechSynthesizer()
    private var queued = 0
    private var release: DispatchWorkItem?
    // Silence that ends listening: before the first word, and after the user stopped talking.
    private let waitForSpeech = 8.0
    private let pauseAfterSpeech = 1.8

    override public func load() {
        synth.delegate = self
    }

    @objc func available(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "it-IT"
        let recognizer = SFSpeechRecognizer(locale: Locale(identifier: lang))
        call.resolve(["available": recognizer?.supportsOnDeviceRecognition ?? false])
    }

    // Asks for the speech and microphone permissions the first time, then starts listening.
    @objc func start(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "it-IT"
        SFSpeechRecognizer.requestAuthorization { status in
            guard status == .authorized else { return call.reject("speech permission denied", "denied") }
            self.requestMicrophone { granted in
                guard granted else { return call.reject("microphone permission denied", "denied") }
                DispatchQueue.main.async {
                    do {
                        try self.begin(lang)
                        call.resolve()
                    } catch {
                        self.finish()
                        call.reject("could not start listening: \(error.localizedDescription)")
                    }
                }
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.finish()
            call.resolve()
        }
    }

    @objc func speak(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        let lang = call.getString("lang") ?? "it-IT"
        DispatchQueue.main.async {
            guard !text.isEmpty else { return call.resolve() }
            do {
                try self.duck()
            } catch {
                return call.reject("audio session failed: \(error.localizedDescription)")
            }
            let utterance = AVSpeechUtterance(string: text)
            utterance.voice = self.bestVoice(lang)
            utterance.rate = AVSpeechUtteranceDefaultSpeechRate
            utterance.postUtteranceDelay = 0.05
            self.queued += 1
            self.synth.speak(utterance)
            call.resolve()
        }
    }

    @objc func stopSpeaking(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.queued = 0
            self.synth.stopSpeaking(at: .immediate)
            self.scheduleRelease()
            call.resolve()
        }
    }

    // MARK: listening

    private func requestMicrophone(_ done: @escaping (Bool) -> Void) {
        if #available(iOS 17.0, *) {
            AVAudioApplication.requestRecordPermission(completionHandler: done)
        } else {
            AVAudioSession.sharedInstance().requestRecordPermission(done)
        }
    }

    private func begin(_ lang: String) throws {
        finish()
        queued = 0
        synth.stopSpeaking(at: .immediate)
        release?.cancel()
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: lang)), recognizer.supportsOnDeviceRecognition else {
            throw NSError(domain: "Voice", code: 1, userInfo: [NSLocalizedDescriptionKey: "no on-device recognition for \(lang)"])
        }
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP, .duckOthers])
        try session.setActive(true)

        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        req.requiresOnDeviceRecognition = true
        if #available(iOS 16.0, *) { req.addsPunctuation = true }
        request = req
        transcript = ""

        let input = engine.inputNode
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) { buffer, _ in
            req.append(buffer)
        }
        engine.prepare()
        try engine.start()

        task = recognizer.recognitionTask(with: req) { [weak self] result, error in
            DispatchQueue.main.async {
                // A late callback from a previous recognition is ignored.
                guard let self, self.request === req else { return }
                if let result {
                    self.transcript = result.bestTranscription.formattedString
                    self.notifyListeners("partial", data: ["text": self.transcript])
                    if result.isFinal { return self.finish() }
                    self.armSilence(self.pauseAfterSpeech)
                }
                if error != nil { self.finish() }
            }
        }
        armSilence(waitForSpeech)
    }

    private func armSilence(_ seconds: Double) {
        silence?.cancel()
        let work = DispatchWorkItem { [weak self] in self?.finish() }
        silence = work
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: work)
    }

    // Ends listening (no-op when not listening) and hands the text to the page.
    private func finish() {
        guard let req = request else { return }
        request = nil
        silence?.cancel()
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
        req.endAudio()
        task?.cancel()
        task = nil
        notifyListeners("result", data: ["text": transcript])
        scheduleRelease()
    }

    // MARK: speaking

    private func duck() throws {
        release?.cancel()
        let session = AVAudioSession.sharedInstance()
        if session.category != .playback || !session.categoryOptions.contains(.duckOthers) {
            try session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
        }
        try session.setActive(true)
    }

    // The best installed voice for the language (premium > enhanced > default), novelty voices excluded.
    private func bestVoice(_ lang: String) -> AVSpeechSynthesisVoice? {
        let voices = AVSpeechSynthesisVoice.speechVoices().filter { voice in
            guard voice.language == lang else { return false }
            if #available(iOS 17.0, *) { return !voice.voiceTraits.contains(.isNoveltyVoice) }
            return true
        }
        return voices.max { $0.quality.rawValue < $1.quality.rawValue } ?? AVSpeechSynthesisVoice(language: lang)
    }

    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        utteranceEnded()
    }

    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        utteranceEnded()
    }

    private func utteranceEnded() {
        DispatchQueue.main.async {
            self.queued = max(0, self.queued - 1)
            guard self.queued == 0 else { return }
            self.notifyListeners("spoken", data: [:])
            self.scheduleRelease()
        }
    }

    // Gives the audio back to other apps a moment after the last sound, unless something started meanwhile.
    private func scheduleRelease() {
        release?.cancel()
        let work = DispatchWorkItem { [weak self] in
            guard let self, self.request == nil, !self.synth.isSpeaking else { return }
            let session = AVAudioSession.sharedInstance()
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            try? session.setCategory(.ambient)
        }
        release = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8, execute: work)
    }
}
