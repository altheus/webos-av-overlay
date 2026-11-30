# Shield and Pioneer overlay

## Signal path

The Shield plays Plesi, Plex and TiviMate. The FeinTech sends video to the LG C1 and a separate HDMI feed to the SC-LX59. The overlay runs on the LG over the active HDMI input. eARC and native webOS playback are outside the requirements for this profile.

## Feature inventory

| Upstream feature | Decision for this setup |
|---|---|
| Transparent info bar, position, layout and timers | Reuse. Default to three seconds. Keep manual info and pin separate from automatic notices. |
| LG video and colour telemetry | Use the active Shield input for observed HDR mode, resolution and refresh rate. Keep colour details in manual info. |
| Yamaha signal, processing, volume, mute and receiver input | Add a read-only Pioneer provider. First source is the existing Home Assistant integration. Volume and mute belong in manual info. |
| LG audio telemetry | Diagnostic only. The Pioneer receives the soundtrack separately. |
| Per-app Yamaha DSP rules | Omit from this profile. Display the actual listening mode when verified. |
| LG foreground app and Apple TV app reporting | Use Shield foreground app identity when available. Verify the living-room entity and package IDs during playback. |
| Plex and Jellyfin session details | Optional enrichment. Match Plex to the active Shield session. Plesi and TiviMate must work without a media-server session. |
| Automatic info on app, track, processing and source changes | Replace with the narrower mode-change policy below for this profile. |
| Status page, JSON, logs and setup | Retain for troubleshooting. Include source, observation time and availability. |
| Home Assistant hooks, Android companion, Docker | HA supplies receiver data. Companion and Docker remain optional. A Shield-side installation is unnecessary for the first version. |

## Automatic popup specification

- Trigger on a confirmed change in displayed video format (HDR family, resolution or refresh rate), incoming AVR codec, or selected Pioneer listening mode. Keep signal format and listening mode as separate fields.
- Coalesce related changes during a short settling window. Show one overlay for three seconds after the stable change. Suppress repeats, initial background snapshots and unavailable or stale receiver data. Show the first stable mode when Shield playback starts if playback start can be identified reliably.
- App switches, IPTV channel names, title changes, volume changes and polling alone do not trigger the mode popup. A channel change from 50 Hz to 25 Hz does.
- Only label Atmos or DTS:X when a verified source explicitly reports it. Keep Plex track metadata separately labelled from the receiver's observed format.
- Compare live readings during Plex, Plesi and TiviMate playback. Test two IPTV channels with identical modes, a real video mode change, a listening mode change, simultaneous audio/video changes, and HA disconnection/recovery. Confirm playback continues and the overlay dismisses after three seconds.

## Implementation status

The three-second default is implemented for fresh configurations. The Pioneer provider, Shield identification, narrowed trigger policy and end-to-end validation are planned. Existing stored duration settings take precedence.
