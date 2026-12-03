// LuKaMusic on the car screen (CarPlay), like Spotify: tabs for Home, Artists and Your library;
// picking a frequency plays it on the phone and opens CarPlay's Now Playing screen.
// The lists come from the app (setData) and are kept on the phone, so the car shows them even
// before the app has opened again. Playing itself is done by the app's own player.
import CarPlay
import ExpoModulesCore
import UIKit

public class LukaCarPlayModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LukaCarPlay")
    Events("onPlay")

    OnCreate {
      LukaCarPlayStore.shared.module = self
    }
    OnDestroy {
      if LukaCarPlayStore.shared.module === self { LukaCarPlayStore.shared.module = nil }
    }
    OnStartObserving {
      LukaCarPlayStore.shared.listening = true
      DispatchQueue.main.async { LukaCarPlayStore.shared.flush() }
    }
    OnStopObserving {
      LukaCarPlayStore.shared.listening = false
    }

    Function("setData") { (json: String) in
      DispatchQueue.main.async { LukaCarPlayStore.shared.update(json: json) }
    }

    Function("isConnected") { () -> Bool in
      return LukaCarPlayStore.shared.controller != nil
    }
  }

  func play(_ payload: [String: Any]) {
    sendEvent("onPlay", payload)
  }
}

/// What the car shows, and the bridge to the app.
final class LukaCarPlayStore {
  static let shared = LukaCarPlayStore()
  private let savedKey = "luka.carplay.data"

  weak var module: LukaCarPlayModule?
  var listening = false
  var controller: CPInterfaceController?
  private var data: [String: Any] = [:]
  private var pending: [String: Any]?
  private var images: [String: UIImage] = [:]

  init() {
    if let text = UserDefaults.standard.string(forKey: savedKey),
       let raw = text.data(using: .utf8),
       let object = try? JSONSerialization.jsonObject(with: raw) as? [String: Any] {
      data = object
    }
  }

  // MARK: data from the app

  func update(json: String) {
    guard let raw = json.data(using: .utf8),
          let object = try? JSONSerialization.jsonObject(with: raw) as? [String: Any] else { return }
    data = object
    UserDefaults.standard.set(json, forKey: savedKey)
    if controller != nil { showRoot(animated: false) }
  }

  private func text(_ key: String, _ fallback: String) -> String {
    return ((data["labels"] as? [String: Any])?[key] as? String) ?? fallback
  }

  // MARK: car screen

  func connect(_ interface: CPInterfaceController) {
    controller = interface
    showRoot(animated: false)
  }

  func disconnect() {
    controller = nil
  }

  private func showRoot(animated: Bool) {
    guard let controller = controller else { return }
    var tabs: [CPTemplate] = []

    let home = CPListTemplate(title: text("home", "Home"), sections: sections(data["home"]))
    home.tabTitle = text("home", "Home")
    home.tabImage = UIImage(systemName: "house.fill")
    home.emptyViewTitleVariants = [text("empty", "Open LuKaMusic on your phone")]
    tabs.append(home)

    let artists = CPListTemplate(title: text("artists", "Artists"), sections: [CPListSection(items: groupItems(data["artists"]))])
    artists.tabTitle = text("artists", "Artists")
    artists.tabImage = UIImage(systemName: "music.mic")
    artists.emptyViewTitleVariants = [text("empty", "Open LuKaMusic on your phone")]
    tabs.append(artists)

    let library = CPListTemplate(title: text("library", "Your library"), sections: [CPListSection(items: groupItems(data["library"]))])
    library.tabTitle = text("library", "Your library")
    library.tabImage = UIImage(systemName: "heart.fill")
    library.emptyViewTitleVariants = [text("emptyLibrary", "Like frequencies or make playlists on your phone")]
    tabs.append(library)

    let bar = CPTabBarTemplate(templates: tabs)
    controller.setRootTemplate(bar, animated: animated, completion: nil)
  }

  /// Sections of frequencies (Home).
  private func sections(_ value: Any?) -> [CPListSection] {
    guard let list = value as? [[String: Any]] else { return [] }
    return list.compactMap { section in
      let items = trackItems(section["items"])
      guard !items.isEmpty else { return nil }
      return CPListSection(items: items, header: section["title"] as? String, sectionIndexTitle: nil)
    }
  }

  /// Artists, playlists and liked frequencies: each opens its own list.
  private func groupItems(_ value: Any?) -> [CPListItem] {
    guard let list = value as? [[String: Any]] else { return [] }
    let limit = CPListTemplate.maximumItemCount
    return list.prefix(limit).map { group in
      let title = group["title"] as? String ?? ""
      let item = CPListItem(text: title, detailText: group["subtitle"] as? String, image: placeholder())
      item.accessoryType = .disclosureIndicator
      loadImage(group["image"] as? String) { [weak item] image in item?.setImage(image) }
      item.handler = { [weak self] _, completion in
        guard let self = self else { completion(); return }
        let page = CPListTemplate(title: title, sections: [CPListSection(items: self.trackItems(group["items"]))])
        self.controller?.pushTemplate(page, animated: true, completion: nil)
        completion()
      }
      return item
    }
  }

  /// Frequencies: picking one plays it with the rest of the list after it.
  private func trackItems(_ value: Any?) -> [CPListItem] {
    guard let list = value as? [[String: Any]] else { return [] }
    let tracks = Array(list.prefix(CPListTemplate.maximumItemCount))
    let queue = tracks.compactMap { $0["id"] as? Int }
    return tracks.map { track in
      let item = CPListItem(text: track["title"] as? String ?? "", detailText: track["subtitle"] as? String, image: placeholder())
      loadImage(track["image"] as? String) { [weak item] image in item?.setImage(image) }
      let id = track["id"] as? Int ?? 0
      item.handler = { [weak self] _, completion in
        self?.play(id: id, queue: queue)
        completion()
      }
      return item
    }
  }

  // MARK: playing

  private func play(id: Int, queue: [Int]) {
    let payload: [String: Any] = ["id": id, "queue": queue]
    if let module = module, listening {
      module.play(payload)
      showNowPlaying()
    } else {
      // The app has not started on the phone yet: play as soon as it does.
      pending = payload
      let ok = CPAlertAction(title: text("ok", "OK"), style: .cancel) { [weak self] _ in self?.controller?.dismissTemplate(animated: true, completion: nil) }
      let alert = CPAlertTemplate(titleVariants: [text("openPhone", "Open LuKaMusic on your phone once, then pick again")], actions: [ok])
      controller?.presentTemplate(alert, animated: true, completion: nil)
    }
  }

  func flush() {
    guard let payload = pending, let module = module, listening else { return }
    pending = nil
    module.play(payload)
    showNowPlaying()
  }

  private func showNowPlaying() {
    guard let controller = controller else { return }
    if controller.topTemplate is CPNowPlayingTemplate { return }
    controller.pushTemplate(CPNowPlayingTemplate.shared, animated: true, completion: nil)
  }

  // MARK: pictures

  private func placeholder() -> UIImage? {
    return UIImage(systemName: "music.note")
  }

  private func loadImage(_ address: String?, _ done: @escaping (UIImage) -> Void) {
    guard let address = address, !address.isEmpty, let url = URL(string: address) else { return }
    if let cached = images[address] { done(cached); return }
    URLSession.shared.dataTask(with: url) { [weak self] body, _, _ in
      guard let body = body, let image = UIImage(data: body) else { return }
      let small = LukaCarPlayStore.resize(image, to: 120)
      DispatchQueue.main.async {
        self?.images[address] = small
        done(small)
      }
    }.resume()
  }

  private static func resize(_ image: UIImage, to side: CGFloat) -> UIImage {
    let scale = side / max(image.size.width, image.size.height)
    if scale >= 1 { return image }
    let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
    return UIGraphicsImageRenderer(size: size).image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
  }
}

/// The car's screen. iOS creates it when the phone is connected to CarPlay.
@objc(LukaCarPlaySceneDelegate)
public class LukaCarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
  public func templateApplicationScene(_ templateApplicationScene: CPTemplateApplicationScene, didConnect interfaceController: CPInterfaceController) {
    LukaCarPlayStore.shared.connect(interfaceController)
  }

  public func templateApplicationScene(_ templateApplicationScene: CPTemplateApplicationScene, didDisconnectInterfaceController interfaceController: CPInterfaceController) {
    LukaCarPlayStore.shared.disconnect()
  }
}
