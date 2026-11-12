import Capacitor

// The app's own plugins (not from npm) are registered here; Main.storyboard uses this class.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(TimerSoundPlugin())
        bridge?.registerPluginInstance(VoicePlugin())
    }
}
