#import "LukaEqualizer.h"
#import <MediaToolbox/MediaToolbox.h>
#import <objc/runtime.h>
#import <stdatomic.h>

#define BANDS 7
#define MAX_CH 8

static const float kFreqs[BANDS] = {60, 150, 400, 1000, 2400, 6000, 15000};
static float gGains[BANDS];
static atomic_int gVersion = 1;
static atomic_bool gOn = false;
static const void *kAttachedKey = &kAttachedKey;

typedef struct {
  float sampleRate;
  int isFloat;
  int nonInterleaved;
  int version;
  float preamp;
  float coef[BANDS][5];          // b0 b1 b2 a1 a2 (a0 = 1)
  float state[MAX_CH][BANDS][4]; // x1 x2 y1 y2
} LukaEqContext;

static void recompute(LukaEqContext *ctx) {
  float maxGain = 0;
  for (int b = 0; b < BANDS; b++) {
    float g = gGains[b];
    if (g > maxGain) maxGain = g;
    // Peaking filter (RBJ cookbook), Q about one octave.
    float A = powf(10.0f, g / 40.0f);
    float f = fminf(kFreqs[b], ctx->sampleRate * 0.45f);
    float w0 = 2.0f * (float)M_PI * f / ctx->sampleRate;
    float alpha = sinf(w0) / (2.0f * 1.1f);
    float c = cosf(w0);
    float a0 = 1.0f + alpha / A;
    ctx->coef[b][0] = (1.0f + alpha * A) / a0;
    ctx->coef[b][1] = (-2.0f * c) / a0;
    ctx->coef[b][2] = (1.0f - alpha * A) / a0;
    ctx->coef[b][3] = (-2.0f * c) / a0;
    ctx->coef[b][4] = (1.0f - alpha / A) / a0;
  }
  // Boosting can clip: the whole song is lowered by the biggest boost.
  ctx->preamp = powf(10.0f, -maxGain / 20.0f);
}

static inline void run(LukaEqContext *ctx, float *data, long frames, int stride, int ch) {
  if (ch >= MAX_CH) return;
  for (long i = 0; i < frames; i++) {
    float x = data[i * stride] * ctx->preamp;
    for (int b = 0; b < BANDS; b++) {
      float *s = ctx->state[ch][b];
      float *k = ctx->coef[b];
      float y = k[0] * x + k[1] * s[0] + k[2] * s[1] - k[3] * s[2] - k[4] * s[3];
      s[1] = s[0]; s[0] = x; s[3] = s[2]; s[2] = y;
      x = y;
    }
    data[i * stride] = x;
  }
}

static void tapInit(MTAudioProcessingTapRef tap, void *clientInfo, void **tapStorageOut) {
  *tapStorageOut = calloc(1, sizeof(LukaEqContext));
}

static void tapFinalize(MTAudioProcessingTapRef tap) {
  free(MTAudioProcessingTapGetStorage(tap));
}

static void tapPrepare(MTAudioProcessingTapRef tap, CMItemCount maxFrames, const AudioStreamBasicDescription *format) {
  LukaEqContext *ctx = (LukaEqContext *)MTAudioProcessingTapGetStorage(tap);
  if (!ctx) return;
  ctx->sampleRate = format->mSampleRate > 0 ? (float)format->mSampleRate : 44100.0f;
  ctx->isFloat = (format->mFormatID == kAudioFormatLinearPCM) && (format->mFormatFlags & kAudioFormatFlagIsFloat) && format->mBitsPerChannel == 32;
  ctx->nonInterleaved = (format->mFormatFlags & kAudioFormatFlagIsNonInterleaved) != 0;
  ctx->version = 0;
  memset(ctx->state, 0, sizeof(ctx->state));
}

static void tapProcess(MTAudioProcessingTapRef tap, CMItemCount frames, MTAudioProcessingTapFlags flags,
                       AudioBufferList *buffers, CMItemCount *framesOut, MTAudioProcessingTapFlags *flagsOut) {
  if (MTAudioProcessingTapGetSourceAudio(tap, frames, buffers, flagsOut, NULL, framesOut) != noErr) return;
  LukaEqContext *ctx = (LukaEqContext *)MTAudioProcessingTapGetStorage(tap);
  if (!ctx || !ctx->isFloat || !atomic_load(&gOn)) return;
  int version = atomic_load(&gVersion);
  if (ctx->version != version) { recompute(ctx); ctx->version = version; }
  long count = (long)*framesOut;
  for (UInt32 i = 0; i < buffers->mNumberBuffers; i++) {
    AudioBuffer buffer = buffers->mBuffers[i];
    float *data = (float *)buffer.mData;
    if (!data) continue;
    if (ctx->nonInterleaved) {
      run(ctx, data, count, 1, (int)i);
    } else {
      int channels = (int)MAX(buffer.mNumberChannels, 1);
      for (int c = 0; c < channels; c++) run(ctx, data + c, count, channels, c);
    }
  }
}

@implementation LukaEqualizer

+ (void)setGains:(NSArray<NSNumber *> *)gains {
  BOOL any = NO;
  for (int b = 0; b < BANDS; b++) {
    float g = b < (int)gains.count ? gains[b].floatValue : 0;
    g = fmaxf(-12.0f, fminf(12.0f, g));
    gGains[b] = g;
    if (fabsf(g) > 0.05f) any = YES;
  }
  atomic_fetch_add(&gVersion, 1);
  atomic_store(&gOn, any);
}

+ (BOOL)isOn { return atomic_load(&gOn); }

+ (void)attachToItem:(AVPlayerItem *)item {
  if (!item || objc_getAssociatedObject(item, kAttachedKey)) return;
  objc_setAssociatedObject(item, kAttachedKey, @YES, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  [item.asset loadTracksWithMediaType:AVMediaTypeAudio completionHandler:^(NSArray<AVAssetTrack *> *tracks, NSError *error) {
    AVAssetTrack *track = tracks.firstObject;
    if (!track) return;
    dispatch_async(dispatch_get_main_queue(), ^{
      // Something else already uses this song's audio (Expo's sampling): leave it alone.
      if (item.audioMix) return;
      MTAudioProcessingTapCallbacks callbacks;
      callbacks.version = kMTAudioProcessingTapCallbacksVersion_0;
      callbacks.clientInfo = NULL;
      callbacks.init = tapInit;
      callbacks.finalize = tapFinalize;
      callbacks.prepare = tapPrepare;
      callbacks.unprepare = NULL;
      callbacks.process = tapProcess;
      MTAudioProcessingTapRef tap = NULL;
      if (MTAudioProcessingTapCreate(kCFAllocatorDefault, &callbacks, kMTAudioProcessingTapCreationFlag_PostEffects, &tap) != noErr || !tap) return;
      AVMutableAudioMixInputParameters *params = [AVMutableAudioMixInputParameters audioMixInputParametersWithTrack:track];
      params.audioTapProcessor = tap;
      AVMutableAudioMix *mix = [AVMutableAudioMix audioMix];
      mix.inputParameters = @[params];
      item.audioMix = mix;
      CFRelease(tap);
    });
  }];
}

@end
