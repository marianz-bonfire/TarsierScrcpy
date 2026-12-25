import {
  annexBSplitNalu,
  h264SearchConfiguration,
  h265ParseSequenceParameterSet,
  h265ParseVideoParameterSet,
  h265SearchConfiguration,
  ScrcpyVideoCodecId,
} from '@yume-chan/scrcpy';
import { ArrayBufferTarget, Muxer } from 'webm-muxer';

const CODEC_NAMES = {
  [ScrcpyVideoCodecId.H264]: 'V_MPEG4/ISO/AVC',
  [ScrcpyVideoCodecId.H265]: 'V_MPEGH/ISO/HEVC',
};

/** Recordings live in memory, so long ones are split into several files. */
const MAX_FILE_SIZE = 512 * 1024 * 1024;

/** Build an `avcC` record from the stream's parameter sets. */
export function createAvcConfig(data) {
  const { sequenceParameterSet: sps, pictureParameterSet: pps } = h264SearchConfiguration(data);
  return new Uint8Array([
    1, sps[1], sps[2], sps[3], 0xff,
    0xe1, sps.length >> 8, sps.length & 0xff, ...sps,
    1, pps.length >> 8, pps.length & 0xff, ...pps,
  ]);
}

/** Build an `hvcC` record from the stream's parameter sets. */
export function createHevcConfig(data) {
  const { videoParameterSet, sequenceParameterSet, pictureParameterSet } =
    h265SearchConfiguration(data);
  const vps = h265ParseVideoParameterSet(videoParameterSet.rbsp);
  const sps = h265ParseSequenceParameterSet(sequenceParameterSet.rbsp);
  const { generalProfileTier: profile, general_level_idc: level } = vps.profileTierLevel;
  const segmentation = sps.vuiParameters?.min_spatial_segmentation_idc ?? 0;

  const record = [
    1,
    (profile.profile_space << 6) | (Number(profile.tier_flag) << 5) | profile.profile_idc,
    ...profile.profileCompatibilitySet,
    ...profile.constraintSet,
    level,
    0xf0 | (segmentation >> 8), segmentation & 0xff,
    0xfc,
    0xfc | sps.chroma_format_idc,
    0xf8 | sps.bit_depth_luma_minus8,
    0xf8 | sps.bit_depth_chroma_minus8,
    0, 0,
    ((vps.vps_max_layers_minus1 + 1) << 3) | (Number(vps.vps_temporal_id_nesting_flag) << 2) | 3,
    3,
  ];
  for (const { nal_unit_type: type, data: nalu } of [
    videoParameterSet,
    sequenceParameterSet,
    pictureParameterSet,
  ]) {
    record.push(type, 0, 1, nalu.length >> 8, nalu.length & 0xff, ...nalu);
  }
  return new Uint8Array(record);
}

/** Matroska stores length-prefixed NAL units instead of start codes. */
export function toLengthPrefixed(data) {
  const units = [...annexBSplitNalu(data)];
  const sample = new Uint8Array(units.reduce((size, unit) => size + unit.length + 4, 0));
  const view = new DataView(sample.buffer);
  let offset = 0;
  for (const unit of units) {
    view.setUint32(offset, unit.length);
    sample.set(unit, offset + 4);
    offset += unit.length + 4;
  }
  return sample;
}

/**
 * Saves the encoded stream as-is into a Matroska file, with no re-encoding.
 *
 * A file holds a single video size, so rotating the device finishes the
 * current file and starts another one.
 */
export class Recorder {
  #codec;
  #onFile;
  #config;
  #size = { width: 0, height: 0 };
  #hasAudio = false;
  #recording = false;
  #muxer;
  #firstTimestamp;
  #lastVideoTimestamp;
  #bytes = 0;
  #files = 0;

  constructor({ codec, onFile }) {
    this.#codec = codec;
    this.#onFile = onFile;
  }

  get recording() {
    return this.#recording;
  }

  enableAudio() {
    this.#hasAudio = true;
  }

  /** Recording really begins at the next key frame. */
  start() {
    this.#files = 0;
    this.#recording = true;
  }

  /** Returns false when it stopped before any video arrived. */
  stop() {
    this.#recording = false;
    this.#finish();
    return this.#files > 0;
  }

  addVideo(packet, size) {
    if (packet.type === 'configuration') {
      this.#finish();
      this.#config = packet.data.slice();
      this.#size = { ...size };
      return;
    }
    if (!this.#recording) return;
    if (this.#muxer && packet.keyframe && this.#bytes > MAX_FILE_SIZE) this.#finish();

    let meta;
    if (!this.#muxer) {
      if (!packet.keyframe || !this.#config) return;
      this.#begin(Number(packet.pts));
      const isHevc = this.#codec === ScrcpyVideoCodecId.H265;
      const description = (isHevc ? createHevcConfig : createAvcConfig)(this.#config);
      meta = { decoderConfig: { codec: '', description } };
    }

    const sample = toLengthPrefixed(packet.data);
    this.#lastVideoTimestamp = Number(packet.pts) - this.#firstTimestamp;
    this.#muxer.addVideoChunkRaw(
      sample,
      packet.keyframe ? 'key' : 'delta',
      this.#lastVideoTimestamp,
      meta
    );
    this.#bytes += sample.length;
  }

  /** @param packet 16-bit stereo PCM at 48 kHz */
  addAudio(packet) {
    if (!this.#muxer) return;
    const timestamp = Number(packet.pts) - this.#firstTimestamp;
    if (timestamp < 0) return;
    this.#muxer.addAudioChunkRaw(packet.data, 'key', timestamp);
    this.#bytes += packet.data.length;
  }

  #begin(timestamp) {
    this.#firstTimestamp = timestamp;
    this.#lastVideoTimestamp = undefined;
    this.#bytes = 0;
    this.#muxer = new Muxer({
      target: new ArrayBufferTarget(),
      type: 'matroska',
      firstTimestampBehavior: 'permissive',
      video: { codec: CODEC_NAMES[this.#codec], ...this.#size },
      audio: this.#hasAudio
        ? { codec: 'A_PCM/INT/LIT', sampleRate: 48000, numberOfChannels: 2, bitDepth: 16 }
        : undefined,
    });
  }

  #finish() {
    const muxer = this.#muxer;
    this.#muxer = undefined;
    if (!muxer || this.#lastVideoTimestamp === undefined) return;
    this.#files += 1;
    muxer.finalize();
    this.#onFile(new Blob([muxer.target.buffer], { type: 'video/x-matroska' }));
  }
}
