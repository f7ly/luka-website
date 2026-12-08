import SwiftUI
import WidgetKit

@main
struct LukaWidgets: WidgetBundle {
  var body: some Widget {
    SongOfDayWidget()
    NowPlayingActivity()
  }
}
