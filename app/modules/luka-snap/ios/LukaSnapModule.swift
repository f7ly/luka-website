// Snapchat like Spotify: the song card as a sticker in Snapchat's camera, with the song's link attached.
// Uses Snap Creative Kit; the Client ID is SCSDKClientId in Info.plist.
import ExpoModulesCore
import SCSDKCreativeKit
import UIKit

public class LukaSnapModule: Module {
  private var api: SCSDKSnapAPI?

  public func definition() -> ModuleDefinition {
    Name("LukaSnap")

    AsyncFunction("shareToSnapchat") { (path: String, link: String, promise: Promise) in
      DispatchQueue.main.async {
        guard let app = URL(string: "snapchat://"), UIApplication.shared.canOpenURL(app) else { promise.resolve(false); return }
        let file = path.hasPrefix("file://") ? (URL(string: path)?.path ?? path) : path
        guard let image = UIImage(contentsOfFile: file) else { promise.resolve(false); return }
        let sticker = SCSDKSnapSticker(stickerImage: image)
        let content = SCSDKNoSnapContent()
        content.sticker = sticker
        if !link.isEmpty { content.attachmentUrl = link }
        let api = SCSDKSnapAPI()
        self.api = api
        api.startSending(content) { error in
          DispatchQueue.main.async {
            self.api = nil
            promise.resolve(error == nil)
          }
        }
      }
    }
  }
}
