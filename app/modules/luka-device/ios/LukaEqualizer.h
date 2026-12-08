#import <AVFoundation/AVFoundation.h>
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// The equalizer: seven bands (60 Hz to 15 kHz) applied to each song through an audio tap.
@interface LukaEqualizer : NSObject
/// Gains in dB (-12…+12), one per band. All zero turns the equalizer off.
+ (void)setGains:(NSArray<NSNumber *> *)gains NS_SWIFT_NAME(setGains(_:));
+ (BOOL)isOn NS_SWIFT_NAME(isOn());
/// Adds the equalizer to a song (once; it waits for the song's audio to load).
+ (void)attachToItem:(AVPlayerItem *)item NS_SWIFT_NAME(attach(to:));
@end

NS_ASSUME_NONNULL_END
