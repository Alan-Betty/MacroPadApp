# MacroPad

MacroPad turns an Android phone into a Wi-Fi control deck for a computer. The
phone client is a native Expo app targeting SDK 58; the computer companion
detects the foreground window and runs validated keyboard shortcuts and media
keys.

## Current milestone

- Expo SDK 58 Android client with an editable deck, local persistence,
  app-aware profiles, and media controls. Buttons and inputs use
  React Native Reusables, the shadcn/ui-inspired native component generator.
- Linux companion for X11 desktops. It pairs one phone with a temporary PIN,
  watches the active window title, and sends supported actions through
  `xdotool`.
- Wi-Fi only. USB transport, multi-device sessions, and native integrations
  for other desktop operating systems are not part of this first slice.

The main screen answers: **which app is in focus, and which shortcut can I fire
next?** Its product-specific element is the active-window profile strip. The
screen follows the dealt `true-black-flat` direction (seed `75247540`), with
lime reserved for active/key data and inverted white for the primary action.

## Run the Linux companion

Linux X11 and `xdotool` are required for desktop actions. Install the Python
dependency and start the host:

```sh
python3 -m venv .venv
.venv/bin/pip install -r host/requirements.txt
.venv/bin/python host/companion.py
```

The terminal prints a companion address and a temporary six-digit pairing PIN.
Allow inbound TCP port `8765` on the computer's private-network firewall.

## Run the Expo Android app

Install the JavaScript dependencies and start Expo:

```sh
npm install
npx expo start
```

Open the project in Expo Go on an Android phone on the same Wi-Fi. In MacroPad,
open **Connect**, enter the companion address and PIN, and tap **Connect**.
The app's Android configuration allows cleartext traffic for the local
`ws://` connection. This first version does not encrypt LAN traffic: use it
only on a trusted private network, not on public Wi-Fi or an untrusted LAN.

The development environment has no Java/Android SDK or attached phone, so an
Android native build and on-device interaction still need to be verified on a
machine with the Android toolchain.

The UI component setup uses React Native Reusables with NativeWind; generated
components live in `components/ui/` and use the shared dark theme.

## Included profiles

The deck switches between general, browser, code-editor, and media profiles
based on the active window title. The profile selector can override automatic
selection. Pad edits and custom profiles are saved on the phone with
AsyncStorage; clearing app storage restores the shipped examples.

The sample shortcuts are starting points, not proof that every desktop
application uses the same bindings. Edit a pad to match your own application.
The host currently injects keys with `xdotool` and reads the active X11 window
title. Wayland, Windows, macOS, and per-application native integrations need
platform-specific companion adapters before they are supported.

## Build plan

- [x] Define the phone/host message contract, LAN pairing, and supported
  actions.
- [x] Build the Expo SDK 58 control deck, local customization, profiles, and
  media surface with React Native Reusables.
- [x] Build the Linux companion for pairing, active-window detection, and
  allow-listed shortcut/media dispatch.
- [x] Verify Expo bundling, dependency alignment, companion protocol tests, and
  clean dependency audit.
- [ ] Pair from a physical Android device and verify actions against real
  desktop applications.
- [ ] Add encrypted LAN transport and platform-specific adapters before wider
  distribution; revisit USB after the Wi-Fi path is stable.
