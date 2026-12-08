import ActivityKit
import Foundation

/// What's playing, for the Live Activity (the same shape is defined in the app's LukaDevice module).
struct LukaPlayAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    var title: String
    var artist: String
    var playing: Bool
  }
  var trackId: Int
}
