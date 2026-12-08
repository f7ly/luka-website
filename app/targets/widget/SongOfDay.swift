import SwiftUI
import WidgetKit

/// Today's song on the home screen: the cover, the title and the artist. Tapping opens it in LuKaMusic.
struct SongEntry: TimelineEntry {
  let date: Date
  let id: Int
  let title: String
  let artist: String
  let cover: UIImage?
}

struct SongProvider: TimelineProvider {
  func placeholder(in context: Context) -> SongEntry {
    SongEntry(date: Date(), id: 0, title: "LuKaMusic", artist: "", cover: nil)
  }

  func getSnapshot(in context: Context, completion: @escaping (SongEntry) -> Void) {
    load { completion($0) }
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<SongEntry>) -> Void) {
    load { entry in
      // A new song every day (the server's day starts at midnight UTC); checked again in a few hours.
      completion(Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(3 * 3600))))
    }
  }

  private func load(_ done: @escaping (SongEntry) -> Void) {
    guard let url = URL(string: "https://app.lukahere.com/api/app/x/widget") else { return done(SongEntry(date: Date(), id: 0, title: "LuKaMusic", artist: "", cover: nil)) }
    URLSession.shared.dataTask(with: url) { data, _, _ in
      guard let data = data, let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
        return done(SongEntry(date: Date(), id: 0, title: "LuKaMusic", artist: "", cover: nil))
      }
      let id = json["id"] as? Int ?? 0
      let title = json["title"] as? String ?? ""
      let artist = json["artist"] as? String ?? ""
      var cover = json["cover"] as? String ?? ""
      if cover.hasPrefix("/") { cover = "https://app.lukahere.com" + cover }
      guard let coverURL = URL(string: cover), !cover.isEmpty else {
        return done(SongEntry(date: Date(), id: id, title: title, artist: artist, cover: nil))
      }
      URLSession.shared.dataTask(with: coverURL) { imageData, _, _ in
        // Widgets have little memory: the cover is drawn small.
        var image: UIImage? = nil
        if let imageData = imageData, let full = UIImage(data: imageData) {
          let size = CGSize(width: 360, height: 360 * full.size.height / max(full.size.width, 1))
          image = UIGraphicsImageRenderer(size: size).image { _ in full.draw(in: CGRect(origin: .zero, size: size)) }
        }
        done(SongEntry(date: Date(), id: id, title: title, artist: artist, cover: image))
      }.resume()
    }.resume()
  }
}

struct SongOfDayView: View {
  @Environment(\.widgetFamily) var family
  let entry: SongEntry

  var body: some View {
    let art = Group {
      if let cover = entry.cover {
        Image(uiImage: cover).resizable().aspectRatio(contentMode: .fill)
      } else {
        Color(white: 0.15).overlay(Image(systemName: "music.note").font(.title).foregroundColor(.white.opacity(0.6)))
      }
    }
    Group {
      if family == .systemSmall {
        VStack(alignment: .leading, spacing: 6) {
          art.frame(width: 64, height: 64).clipShape(RoundedRectangle(cornerRadius: 8))
          Spacer(minLength: 0)
          Text("أغنية اليوم").font(.caption2).foregroundColor(.white.opacity(0.6))
          Text(entry.title).font(.footnote.bold()).foregroundColor(.white).lineLimit(2)
          Text(entry.artist).font(.caption2).foregroundColor(.white.opacity(0.7)).lineLimit(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
      } else {
        HStack(spacing: 14) {
          art.frame(width: 110, height: 110).clipShape(RoundedRectangle(cornerRadius: 10))
          VStack(alignment: .leading, spacing: 4) {
            Text("أغنية اليوم").font(.caption).foregroundColor(.white.opacity(0.6))
            Text(entry.title).font(.headline).foregroundColor(.white).lineLimit(2)
            Text(entry.artist).font(.subheadline).foregroundColor(.white.opacity(0.7)).lineLimit(1)
            Spacer(minLength: 0)
            Label("LuKaMusic", systemImage: "play.circle.fill").font(.caption.bold()).foregroundColor(.white)
          }
          Spacer(minLength: 0)
        }
      }
    }
    .widgetURL(URL(string: entry.id > 0 ? "luka://track/\(entry.id)" : "luka://"))
    .widgetBackgroundCompat()
  }
}

extension View {
  @ViewBuilder func widgetBackgroundCompat() -> some View {
    if #available(iOS 17.0, *) {
      self.containerBackground(for: .widget) { Color.black }
    } else {
      self.padding().background(Color.black)
    }
  }
}

struct SongOfDayWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "LukaSongOfDay", provider: SongProvider()) { entry in
      SongOfDayView(entry: entry)
    }
    .configurationDisplayName("أغنية اليوم")
    .description("أغنية جديدة كل يوم من LuKaMusic.")
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}
