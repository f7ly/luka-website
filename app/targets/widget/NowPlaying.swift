import ActivityKit
import SwiftUI
import WidgetKit

/// What's playing, on the lock screen and in the Dynamic Island.
struct NowPlayingActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: LukaPlayAttributes.self) { context in
      HStack(spacing: 12) {
        Image(systemName: context.state.playing ? "waveform" : "pause.fill")
          .font(.title2).foregroundColor(.white).frame(width: 44, height: 44)
          .background(Color.white.opacity(0.12)).clipShape(RoundedRectangle(cornerRadius: 8))
        VStack(alignment: .leading, spacing: 2) {
          Text(context.state.title).font(.headline).foregroundColor(.white).lineLimit(1)
          Text(context.state.artist).font(.subheadline).foregroundColor(.white.opacity(0.7)).lineLimit(1)
        }
        Spacer()
        Text("LuKa").font(.caption.bold()).foregroundColor(.white.opacity(0.6))
      }
      .padding(14)
      .activityBackgroundTint(Color.black)
      .activitySystemActionForegroundColor(.white)
      .widgetURL(URL(string: "luka://player"))
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Image(systemName: context.state.playing ? "waveform" : "pause.fill").font(.title3).foregroundColor(.white)
        }
        DynamicIslandExpandedRegion(.center) {
          VStack(spacing: 2) {
            Text(context.state.title).font(.headline).lineLimit(1)
            Text(context.state.artist).font(.caption).foregroundColor(.secondary).lineLimit(1)
          }
        }
        DynamicIslandExpandedRegion(.trailing) {
          Text("LuKa").font(.caption.bold()).foregroundColor(.secondary)
        }
      } compactLeading: {
        Image(systemName: context.state.playing ? "waveform" : "pause.fill").foregroundColor(.white)
      } compactTrailing: {
        Text(context.state.title).font(.caption2).lineLimit(1).frame(maxWidth: 60)
      } minimal: {
        Image(systemName: "waveform").foregroundColor(.white)
      }
      .widgetURL(URL(string: "luka://player"))
    }
  }
}
