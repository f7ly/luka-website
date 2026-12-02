// Asks iOS for Bluetooth and local network access, so both show up under the app in the iPhone's Settings
// (headphones and speakers on the same Wi-Fi, like Spotify).
import CoreBluetooth
import ExpoModulesCore
import Network
import UIKit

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

    // Instagram Stories like Spotify: the song card as a sticker on the cover's colours, opened straight
    // in Instagram's story editor. Needs the Meta App ID (source_application).
    AsyncFunction("shareToInstagramStories") { (path: String, top: String, bottom: String, appId: String, promise: Promise) in
      DispatchQueue.main.async {
        guard let url = URL(string: "instagram-stories://share?source_application=" + appId),
              UIApplication.shared.canOpenURL(url) else { promise.resolve(false); return }
        let file = path.hasPrefix("file://") ? (URL(string: path)?.path ?? path) : path
        guard let data = FileManager.default.contents(atPath: file) else { promise.resolve(false); return }
        let items: [[String: Any]] = [[
          "com.instagram.sharedSticker.stickerImage": data,
          "com.instagram.sharedSticker.backgroundTopColor": top,
          "com.instagram.sharedSticker.backgroundBottomColor": bottom,
        ]]
        UIPasteboard.general.setItems(items, options: [.expirationDate: Date().addingTimeInterval(300)])
        UIApplication.shared.open(url, options: [:]) { ok in promise.resolve(ok) }
      }
    }

    Function("canOpen") { (scheme: String) -> Bool in
      guard let url = URL(string: scheme + "://") else { return false }
      return UIApplication.shared.canOpenURL(url)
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
