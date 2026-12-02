// Asks iOS for Bluetooth and local network access, so both show up under the app in the iPhone's Settings
// (headphones and speakers on the same Wi-Fi, like Spotify).
import CoreBluetooth
import ExpoModulesCore
import Network

public class LukaDeviceModule: Module {
  private var bluetooth: CBCentralManager?
  private var browser: NWBrowser?

  public func definition() -> ModuleDefinition {
    Name("LukaDevice")

    Function("askBluetooth") { () -> Void in
      DispatchQueue.main.async {
        if self.bluetooth == nil {
          self.bluetooth = CBCentralManager(delegate: nil, queue: nil, options: [CBCentralManagerOptionShowPowerAlertKey: false])
        }
      }
    }

    Function("askLocalNetwork") { () -> Void in
      DispatchQueue.main.async {
        // Looking for nearby speakers is what makes iOS ask; stop after a few seconds.
        let params = NWParameters()
        params.includePeerToPeer = true
        let b = NWBrowser(for: .bonjour(type: "_lukamusic._tcp", domain: nil), using: params)
        b.stateUpdateHandler = { _ in }
        b.browseResultsChangedHandler = { _, _ in }
        b.start(queue: .main)
        self.browser = b
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) {
          self.browser?.cancel()
          self.browser = nil
        }
      }
    }
  }
}
