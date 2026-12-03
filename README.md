# MacroPad

MacroPad turns an Android phone into a fullscreen, landscape-first control deck
for a computer. The phone client is an Expo app targeting SDK 58; the Linux
companion detects the foreground window and runs validated keyboard shortcuts
and media keys.

## Current milestone

- Expo SDK 58 Android client with an editable deck, local persistence,
  app-aware profiles, and media controls. Buttons and inputs use
  React Native Reusables, the shadcn/ui-inspired native component generator.
- Linux companion with X11 (`xdotool`) and Wayland (`ydotool`) action backends.
  Active-window title detection is currently X11-only.
- USB auto-connect through ADB reverse, plus Wi-Fi pairing from an in-app QR
  scanner. Multi-device sessions and native integrations for other desktop
  operating systems are not part of this first slice.

The main screen answers: **which app is in focus, and which shortcut can I fire
next?** Its product-specific element is the active-window profile strip. The
screen follows the dealt `true-black-flat` direction (seed `75247540`), with
lime reserved for active/key data and inverted white for the primary action.

## Run the Linux companion

Install the Python dependencies and start the host. On Arch Linux, install the
system tools with:

```sh
sudo pacman -S android-tools xdotool ydotool
python3 -m venv .venv
.venv/bin/pip install -r host/requirements.txt
.venv/bin/python host/companion.py
```

`android-tools` provides ADB for wired auto-connect. ADB requires USB debugging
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

## Included profiles

The deck switches between general, browser, code-editor, and media profiles
based on the active window title. The profile selector can override automatic
selection. Pad edits and custom profiles are saved on the phone with
AsyncStorage; clearing app storage restores the shipped examples.

The sample shortcuts are starting points, not proof that every desktop
application uses the same bindings. Edit a pad to match your own application.
On Wayland, use the manual profile selector because active-window title
detection is X11-only. Windows, macOS, and per-application native integrations
need platform-specific companion adapters before they are supported.

## Build plan

- [x] Define the phone/host message contract, LAN pairing, and supported
  actions.
- [x] Build the Expo SDK 58 control deck, local customization, profiles, and
  media surface with React Native Reusables.
- [x] Build the Linux companion for pairing, active-window detection, and
  allow-listed shortcut/media dispatch.
- [x] Verify Expo bundling, dependency alignment, companion protocol tests, and
  clean dependency audit.
- [ ] Pair from a physical Android device over Wi-Fi and USB, and verify
  actions against real desktop applications.
- [ ] Add encrypted LAN transport and platform-specific adapters before wider
  distribution.
