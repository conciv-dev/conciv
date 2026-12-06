import {
  VideoPlayer,
  VideoPlayerBigPlay,
  VideoPlayerControlGroup,
  VideoPlayerControls,
  VideoPlayerFullscreenButton,
  VideoPlayerMedia,
  VideoPlayerMuteButton,
  VideoPlayerPlayButton,
  VideoPlayerPoster,
  VideoPlayerTime,
  VideoPlayerTimeSlider,
} from '@/components/ui/video-player'

export function DocsVideo({name, label}: {name: string; label: string}) {
  return (
    <VideoPlayer className="my-6">
      <VideoPlayerMedia aria-label={label} autoPlay muted playsInline loop preload="auto">
        <source src={`/videos/${name}.webm`} type="video/webm" />
        <source src={`/videos/${name}.mp4`} type="video/mp4" />
      </VideoPlayerMedia>
      <VideoPlayerPoster src={`/videos/${name}.jpg`} />
      <VideoPlayerBigPlay />
      <VideoPlayerControls>
        <VideoPlayerTimeSlider />
        <VideoPlayerControlGroup>
          <VideoPlayerPlayButton />
          <VideoPlayerTime className="mr-auto" />
          <VideoPlayerMuteButton />
          <VideoPlayerFullscreenButton />
        </VideoPlayerControlGroup>
      </VideoPlayerControls>
    </VideoPlayer>
  )
}
