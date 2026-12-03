# MacroPad

MacroPad turns an Android phone into a fullscreen, landscape-first control deck
for a computer. The phone client is an Expo app targeting SDK 58; the Linux
companion detects the foreground window, reads real MPRIS playback metadata,
and runs keyboard, media, app, path, and command actions.

## Current milestone

- Expo SDK 58 Android client with a shortcut-first deck, local persistence,
  app-aware profiles, customizable macros, and a live media panel. Buttons and inputs use
  React Native Reusables, the shadcn/ui-inspired native component generator.
- Linux companion with X11 (`xdotool`) and Wayland (`ydotool`) input backends.
  Active-window title detection is currently X11-only; media status and metadata
  come from `playerctl` and the desktop's MPRIS players.
- USB auto-connect through ADB reverse, plus Wi-Fi pairing from an in-app QR
  scanner. Multi-device sessions and native integrations for other desktop
  operating systems are not part of this first slice.

The main screen puts the active profile's macros first. The screen follows the
dealt `true-black-flat` direction (seed `75247540`), with lime reserved for
active/key data and inverted white for the primary action.

## Run the Linux companion

Install the Python dependencies and start the host. On Arch Linux, install the
system tools with:

```sh
sudo pacman -S android-tools playerctl xdotool ydotool
python3 -m venv .venv
.venv/bin/pip install -r host/requirements.txt
.venv/bin/python host/companion.py
```

`android-tools` provides ADB for wired auto-connect. `playerctl` reads playback
status and track details from MPRIS-compatible desktop players. ADB requires USB debugging
to be enabled on the phone and its trust prompt accepted. X11 sessions use
`xdotool`. Wayland sessions use `ydotool`; start `ydotoold` with access to
`/dev/uinput` before sending actions. The companion reports missing input
tools or failed dispatches back in the app. On Arch, start the packaged user
service and enable it for future logins:

```sh
systemctl --user enable --now ydotool.service
```

The session user must have access to `/dev/uinput`; if the service cannot
start, configure that device access through your system's existing udev/ACL
policy.

The terminal prints a companion address, a temporary six-digit pairing PIN, and
a QR code. Allow inbound TCP port `8765` on the computer's private-network
firewall when pairing over Wi-Fi.

## Run the Expo Android app

Install the JavaScript dependencies and start Expo:

```sh
npm install
npx expo start
```

Open the project in Expo Go on an Android phone. For Wi-Fi, put both devices on
the same trusted private network, open **Connect** in MacroPad, and scan the
QR code printed by the companion. Or plug the phone into the computer with USB
debugging enabled and accept Android's trust prompt; ADB reverse is configured
automatically by the companion and MacroPad pairs without manual entry.

The app's Android configuration allows cleartext traffic for the local
`ws://` connection. Wi-Fi traffic is not encrypted: use it only on a trusted
private network, not on public Wi-Fi or an untrusted LAN. USB mode only exposes
the pairing PIN through the loopback interface forwarded by ADB.

The Android JavaScript export does not validate native orientation, immersive
system bars, camera scanning, or physical desktop input. Verify those on a
device before release.

The UI component setup uses React Native Reusables with NativeWind; generated
components live in `components/ui/` and use the shared dark theme.

## Macros and profiles

The deck switches between general, browser, code-editor, and media profiles
based on the active window title. The profile selector can override automatic
selection. Add macros for keyboard shortcuts, media keys, apps, paths, URLs,
and commands. App arguments are tokenized, and commands launch directly without
a shell; shell operators, substitutions, and pipelines are not interpreted.
Macro edits and custom profiles are saved on the phone with AsyncStorage;
clearing app storage restores the shipped examples.

The sample shortcuts are starting points, not proof that every desktop
application uses the same bindings. Edit a macro to match your own application.
The media panel displays the title, artist, album, player, and exact reported
state (Playing, Paused, or Stopped). When no player is active, it says No media;
when status cannot be queried, it reports that separately instead of guessing.
Install `playerctl` on the computer to enable live media information.
On Wayland, use the manual profile selector because active-window title
detection is X11-only. Windows, macOS, and per-application native integrations
need platform-specific companion adapters before they are supported.

## Build plan

- [x] Define the phone/host message contract, LAN pairing, and supported
  actions.
- [x] Build the shortcut-first Expo SDK 58 control deck, custom macros,
  profiles, and live media metadata surface with React Native Reusables.
- [x] Build the Linux companion for pairing, active-window detection, and
  shortcut, media, app/path, and direct-command dispatch.
- [x] Verify Expo bundling, dependency alignment, companion protocol tests, and
  clean dependency audit.
- [ ] Pair from a physical Android device over Wi-Fi and USB, and verify
  actions against real desktop applications.
- [ ] Add encrypted LAN transport and platform-specific adapters before wider
  distribution.
