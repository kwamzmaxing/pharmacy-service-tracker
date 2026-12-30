// The app's web view, with KASA.Rx's own plugin added (widgets, Apple Watch and Apple Health).
import Capacitor

class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(KasaNativePlugin())
    }
}
