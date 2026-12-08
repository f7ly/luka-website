// Asks iOS for Bluetooth and local network access, so both show up under the app in the iPhone's Settings
// (headphones and speakers on the same Wi-Fi, like Spotify).
import ActivityKit
import AVKit
import CoreBluetooth
import CoreSpotlight
import ExpoAudio
import ExpoModulesCore
import Intents
import LocalAuthentication
import UniformTypeIdentifiers
import Network
import UIKit

public class LukaDeviceModule: Module {
  private var bluetooth: CBCentralManager?
  private var browser: NWBrowser?
  private var activity: NSUserActivity?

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

    // Face ID / Touch ID (or the phone's passcode) before LuKaMusic opens, when the listener turned it on.
    Function("canLock") { () -> Bool in
      LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)
    }
    AsyncFunction("unlock") { (reason: String, promise: Promise) in
      let context = LAContext()
      context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { ok, _ in promise.resolve(ok) }
    }

    // Siri and Shortcuts: what was just played is offered again (Siri Suggestions, the Shortcuts app,
    // Spotlight). Opening it opens its app.lukahere.com address, which LuKaMusic plays.
    Function("donate") { (title: String, subtitle: String, link: String) -> Void in
      DispatchQueue.main.async {
        guard let url = URL(string: link) else { return }
        let activity = NSUserActivity(activityType: "com.lukahere.app.play")
        activity.title = title
        activity.webpageURL = url
        activity.isEligibleForSearch = true
        activity.isEligibleForPrediction = true
        activity.persistentIdentifier = link
        activity.suggestedInvocationPhrase = title
        let attributes = CSSearchableItemAttributeSet(contentType: .audio)
        attributes.title = title
        attributes.contentDescription = subtitle
        activity.contentAttributeSet = attributes
        activity.becomeCurrent()
        self.activity = activity
      }
    }

    // Live Activity: what's playing on the lock screen and in the Dynamic Island (iOS 16.2+).
    Function("showPlaying") { (trackId: Int, title: String, artist: String, playing: Bool) -> Void in
      if #available(iOS 16.2, *) { LukaLiveActivity.show(trackId: trackId, title: title, artist: artist, playing: playing) }
    }
    Function("hidePlaying") { () -> Void in
      if #available(iOS 16.2, *) { LukaLiveActivity.hide() }
    }

    // The equalizer: seven bands on every song the app's player plays (all zero = off).
    Function("setEqualizer") { (playlist: AudioPlaylist, gains: [Double]) -> Void in
      LukaEqualizer.setGains(gains.map { NSNumber(value: $0) })
      DispatchQueue.main.async { LukaEqWatcher.shared.watch(playlist.ref) }
    }

    // AirPlay: the system's speaker and TV picker.
    View(LukaRoutePickerView.self) {
      Prop("tint") { (view: LukaRoutePickerView, color: UIColor?) in
        view.picker.tintColor = color ?? .white
        view.picker.activeTintColor = color ?? .white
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

public class LukaRoutePickerView: ExpoView {
  let picker = AVRoutePickerView()
  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    picker.prioritizesVideoDevices = false
    picker.backgroundColor = .clear
    addSubview(picker)
  }
  public override func layoutSubviews() {
    super.layoutSubviews()
    picker.frame = bounds
  }
}

/// A Siri suggestion or Shortcut that was tapped: opens luka://<same path> (luka://track/123),
/// which the app already knows how to play.
public class LukaActivitySubscriber: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
    guard userActivity.activityType == "com.lukahere.app.play",
          let link = userActivity.webpageURL,
          let deep = URL(string: "luka://" + String(link.path.drop(while: { $0 == "/" })) + (link.query.map { "?" + $0 } ?? "")) else { return false }
    DispatchQueue.main.async { UIApplication.shared.open(deep, options: [:], completionHandler: nil) }
    return true
  }
}

/// The same shape as LukaPlayAttributes in the widget target (targets/widget).
@available(iOS 16.1, *)
struct LukaPlayAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    var title: String
    var artist: String
    var playing: Bool
  }
  var trackId: Int
}

@available(iOS 16.2, *)
enum LukaLiveActivity {
  static func show(trackId: Int, title: String, artist: String, playing: Bool) {
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    let state = LukaPlayAttributes.ContentState(title: title, artist: artist, playing: playing)
    Task {
      let current = Activity<LukaPlayAttributes>.activities
      if let same = current.first(where: { $0.attributes.trackId == trackId }) {
        await same.update(ActivityContent(state: state, staleDate: nil))
        return
      }
      for old in current { await old.end(nil, dismissalPolicy: .immediate) }
      _ = try? Activity.request(attributes: LukaPlayAttributes(trackId: trackId), content: ActivityContent(state: state, staleDate: nil))
    }
  }
  static func hide() {
    Task { for old in Activity<LukaPlayAttributes>.activities { await old.end(nil, dismissalPolicy: .immediate) } }
  }
}

/// Adds the equalizer to every song the queue player gets (the one playing and the ones lined up).
final class LukaEqWatcher {
  static let shared = LukaEqWatcher()
  private weak var player: AVQueuePlayer?
  private var observation: NSKeyValueObservation?

  func watch(_ player: AVQueuePlayer) {
    if self.player !== player {
      self.player = player
      observation = player.observe(\.currentItem, options: [.initial, .new]) { player, _ in
        DispatchQueue.main.async { LukaEqWatcher.attachAll(player) }
      }
    }
    LukaEqWatcher.attachAll(player)
  }

  private static func attachAll(_ player: AVQueuePlayer) {
    guard LukaEqualizer.isOn() else { return }
    for item in player.items() { LukaEqualizer.attach(to: item) }
  }
}
