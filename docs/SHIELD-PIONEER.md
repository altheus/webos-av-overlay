# Shield and Pioneer overlay

## Signal path

The Shield plays Plesi, Plex and TiviMate. The FeinTech sends video to the LG C1 and a separate HDMI feed to the SC-LX59. The overlay runs on the LG over the active HDMI input. eARC and native webOS playback are outside the requirements for this profile.

## Feature inventory

| Upstream feature | Decision for this setup |
|---|---|
| Transparent info bar, position, layout and timers | Reuse. Default to three seconds. Keep manual info and pin separate from automatic notices. |
| LG video and colour telemetry | Use the active Shield input for observed HDR mode, resolution and refresh rate. Keep colour details in manual info. |
| Yamaha signal, processing, volume, mute and receiver input | Read the Pioneer directly over its local status interface. Volume and mute appear in manual info. |
| LG audio telemetry | Diagnostic only. The Pioneer receives the soundtrack separately. |
| Per-app Yamaha DSP rules | Omit from this profile. Display the actual listening mode when verified. |
| LG foreground app and Apple TV app reporting | Use the configured Shield HDMI input. Shield foreground app names are optional future context. |
| Plex and Jellyfin session details | Optional enrichment. Match Plex to the active Shield session. Plesi and TiviMate must work without a media-server session. |
| Automatic info on app, track, processing and source changes | Show automatic popups for video format, incoming Pioneer codec and listening mode. |
| Status page, JSON, logs and setup | Retain for troubleshooting. Include source, observation time and availability. |
| Home Assistant hooks, Android companion, Docker | The on-TV watcher reads the Pioneer. Home Assistant, the companion app and Docker are optional. |

## Automatic popup specification

- Trigger on a confirmed change in displayed video format (HDR family, resolution or refresh rate), incoming AVR codec, or selected Pioneer listening mode. Keep signal format and listening mode as separate fields.
- Coalesce related changes during a short settling window. Show one overlay for three seconds after the stable change. Suppress repeats, initial background snapshots and unavailable or stale receiver data. The first stable reading takes a baseline. Starting playback triggers the popup if it changes a mode from that baseline.
- App switches, IPTV channel names, title changes, volume changes and polling alone do not trigger the mode popup. A channel change from 50 Hz to 25 Hz does.
- Only label Atmos or DTS:X when a verified source explicitly reports it. Keep Plex track metadata separately labelled from the receiver's observed format.
- Compare live readings during Plex, Plesi and TiviMate playback. Test two IPTV channels with identical modes, a real video mode change, a listening mode change, simultaneous audio/video changes, and Pioneer disconnection/recovery. Confirm playback continues and the overlay dismisses after three seconds.

## Install the profile

Use the normal on-TV installer with the Pioneer host, its status port, the TV input and the AVR's two-digit input code. For example:

```sh
TV_HOST=root@tv EARC_NONINTERACTIVE=1 EARC_PIONEER_HOST=receiver \
  EARC_PIONEER_PORT=2323 EARC_PIONEER_TV_INPUT='HDMI 1' EARC_PIONEER_INPUT=25 \
  sh scripts/deploy.sh
```

Open AV Overlay Settings on the TV or the watcher's status page on port 41101. Use **Auto info** to control automatic popups. **Show on TV** pins the full info bar for inspection. Fresh configurations display the automatic popup for three seconds. Saved timing preferences take precedence. Under **Display**, use **Info bar typeface** to choose a face for the popup and the pinned info bar.

The Pioneer client reads the main-zone status only. Codec and listening-mode labels come from distinct receiver replies. Unknown listening modes appear as their SR code. A DTS-HD Master Audio report stays labelled as such when the receiver's input status does not distinguish DTS:X.
