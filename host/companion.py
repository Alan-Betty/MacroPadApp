#!/usr/bin/env python3
"""Wi-Fi and ADB companion for the MacroPad Expo client (Linux/X11)."""

from __future__ import annotations

import asyncio
import ipaddress
import json
import os
import secrets
import shlex
import shutil
import socket
import subprocess
import sys
from collections import defaultdict
from typing import Any
from urllib.parse import urlparse

import qrcode
from aiohttp import web


PORT = 8765
PAIRING_PIN = f"{secrets.randbelow(1_000_000):06d}"
ADB_WATCHER_KEY = web.AppKey("adb_watcher", asyncio.Task)
ALLOWED_MODIFIERS = {"ctrl", "alt", "shift", "super"}
ALLOWED_KEYS = (
    {chr(code) for code in range(ord("a"), ord("z") + 1)}
    | {str(number) for number in range(10)}
    | {f"f{number}" for number in range(1, 13)}
    | {
        "space",
        "enter",
        "tab",
        "esc",
        "delete",
        "backspace",
        "up",
        "down",
        "left",
        "right",
        "home",
        "end",
        "page_up",
        "page_down",
        "grave",
        "comma",
        "period",
        "slash",
        "semicolon",
        "bracketleft",
        "bracketright",
        "print",
    }
)
MEDIA_KEYS = {
    "play_pause": "XF86AudioPlay",
    "previous": "XF86AudioPrev",
    "next": "XF86AudioNext",
    "volume_up": "XF86AudioRaiseVolume",
    "volume_down": "XF86AudioLowerVolume",
    "mute": "XF86AudioMute",
}
MEDIA_ACTION_NAMES = set(MEDIA_KEYS)
WAYLAND_KEY_CODES = {
    **dict(zip("1234567890", (2, 3, 4, 5, 6, 7, 8, 9, 10, 11))),
    **dict(
        zip(
            "qwertyuiopasdfghjklzxcvbnm",
            (16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 30, 31, 32, 33, 34, 35, 36, 37, 38, 44, 45, 46, 47, 48, 49, 50),
        )
    ),
    **{f"f{number}": 58 + number for number in range(1, 11)},
    "f11": 87,
    "f12": 88,
    "space": 57,
    "enter": 28,
    "tab": 15,
    "esc": 1,
    "delete": 111,
    "backspace": 14,
    "up": 103,
    "down": 108,
    "left": 105,
    "right": 106,
    "home": 102,
    "end": 107,
    "page_up": 104,
    "page_down": 109,
    "grave": 41,
    "comma": 51,
    "period": 52,
    "slash": 53,
    "semicolon": 39,
    "bracketleft": 26,
    "bracketright": 27,
    "print": 99,
    "ctrl": 29,
    "alt": 56,
    "shift": 42,
    "super": 125,
    "XF86AudioPlay": 164,
    "XF86AudioPrev": 165,
    "XF86AudioNext": 163,
    "XF86AudioRaiseVolume": 115,
    "XF86AudioLowerVolume": 114,
    "XF86AudioMute": 113,
}
failed_pairings: defaultdict[str, int] = defaultdict(int)
paired_client: web.WebSocketResponse | None = None
pairing_lock = asyncio.Lock()


def lan_address() -> str:
    """Return the address selected for the default route without sending data."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("192.0.2.1", 9))
        return sock.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        sock.close()


def active_window_title() -> str:
    if not shutil.which("xdotool"):
        return ""
    try:
        result = subprocess.run(
            ["xdotool", "getactivewindow", "getwindowname"],
            check=True,
            capture_output=True,
            text=True,
            timeout=1,
        )
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        return ""
    return result.stdout.strip()


def shortcut_keys(shortcut: Any) -> list[str]:
    if not isinstance(shortcut, str) or not shortcut.strip():
        raise ValueError("A shortcut is required.")

    raw_keys = [part.strip().lower() for part in shortcut.split("+")]
    if not raw_keys or any(not part for part in raw_keys):
        raise ValueError("Use a shortcut such as Ctrl+Shift+P.")

    modifiers: list[str] = []
    key: str | None = None
    for token in raw_keys:
        if token in ALLOWED_MODIFIERS:
            if token in modifiers:
                raise ValueError("A shortcut cannot repeat a modifier.")
            modifiers.append(token)
        elif token in ALLOWED_KEYS and key is None:
            key = token
        else:
            raise ValueError("That shortcut contains an unsupported key.")

    if key is None:
        raise ValueError("A shortcut needs one key after its modifiers.")
    return [*modifiers, key]


def wayland_session() -> bool:
    return os.environ.get("XDG_SESSION_TYPE", "").lower() == "wayland" or bool(
        os.environ.get("WAYLAND_DISPLAY")
    )


def wayland_key_sequence(keys: list[str]) -> list[str]:
    codes = [WAYLAND_KEY_CODES[key] for key in keys]
    modifiers, key_code = codes[:-1], codes[-1]
    return [
        *(f"{code}:1" for code in modifiers),
        f"{key_code}:1",
        f"{key_code}:0",
        *(f"{code}:0" for code in reversed(modifiers)),
    ]


async def dispatch_action(action: Any) -> str:
    if not isinstance(action, dict):
        raise ValueError("The action payload is invalid.")

    kind = action.get("kind")
    if kind == "hotkey":
        keys = shortcut_keys(action.get("shortcut"))
    elif kind == "media":
        media_action = action.get("action")
        key = (
            MEDIA_KEYS.get(media_action)
            if isinstance(media_action, str) and media_action in MEDIA_ACTION_NAMES
            else None
        )
        if key is None:
            raise ValueError("That media action is not supported.")
        keys = [key]
    elif kind in {"open", "command"}:
        return await dispatch_program_action(action)
    else:
        raise ValueError("That action type is not supported.")

    if wayland_session():
        input_tool = "ydotool"
        ydotool = shutil.which(input_tool)
        if ydotool is None:
            raise RuntimeError("ydotool is required for Wayland. Install ydotool and start ydotoold.")
        socket_path = os.environ.get("YDOTOOL_SOCKET")
        if not socket_path:
            runtime_dir = os.environ.get("XDG_RUNTIME_DIR")
            socket_path = (
                os.path.join(runtime_dir, ".ydotool_socket")
                if runtime_dir
                else "/tmp/.ydotool_socket"
            )
        if not os.path.exists(socket_path):
            raise RuntimeError(
                "ydotoold is not running. Start it with "
                "`systemctl --user start ydotool.service`."
            )
        command = [
            ydotool,
            "key",
            "--key-delay",
            "0",
            *wayland_key_sequence(keys),
        ]
    else:
        input_tool = "xdotool"
        xdotool = shutil.which(input_tool)
        if xdotool is None:
            raise RuntimeError("xdotool is required to send desktop actions.")
        command = [
            xdotool,
            "key",
            "--clearmodifiers",
            "+".join(keys),
        ]

    try:
        process = await asyncio.create_subprocess_exec(
            *command,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.PIPE,
        )
    except OSError as error:
        raise RuntimeError(f"Could not start {input_tool}: {error}") from error
    _, stderr = await process.communicate()
    if process.returncode:
        detail = stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(detail or f"{input_tool} could not send that action.")
    return "+".join(keys)


async def start_program(argv: list[str], description: str) -> str:
    if not argv:
        raise ValueError("Choose an application or command to run.")
    try:
        process = await asyncio.create_subprocess_exec(
            *argv,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
            start_new_session=True,
        )
    except OSError as error:
        raise RuntimeError(f"Could not start {argv[0]}: {error}") from error

    try:
        return_code = await asyncio.wait_for(process.wait(), timeout=0.3)
    except asyncio.TimeoutError:
        return f"Started {description}."
    if return_code:
        raise RuntimeError(f"{argv[0]} exited with status {return_code}.")
    return f"Started {description}."


def parse_arguments(value: Any, field_name: str) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, str) or len(value) > 2048:
        raise ValueError(f"{field_name} must be a text value under 2048 characters.")
    try:
        return shlex.split(value)
    except ValueError as error:
        raise ValueError(f"Could not parse {field_name}: {error}") from error


async def dispatch_program_action(action: dict[str, Any]) -> str:
    kind = action.get("kind")
    if kind == "command":
        command = action.get("command")
        if not isinstance(command, str) or not command.strip() or len(command) > 2048:
            raise ValueError("Enter a command under 2048 characters.")
        argv = parse_arguments(command, "command")
        if not argv:
            raise ValueError("Enter a command to run.")
        executable = shutil.which(argv[0])
        if executable is None and not (
            os.path.isabs(argv[0]) and os.access(argv[0], os.X_OK)
        ):
            raise ValueError(f"Command not found: {argv[0]}")
        argv[0] = executable or argv[0]
        return await start_program(argv, argv[0])

    target = action.get("target")
    if not isinstance(target, str) or not target.strip() or len(target) > 1024:
        raise ValueError("Enter an application, path, or URL under 1024 characters.")
    target = os.path.expanduser(target.strip())
    arguments = parse_arguments(action.get("arguments"), "application arguments")
    parsed_url = urlparse(target)
    if parsed_url.scheme:
        if parsed_url.scheme not in {"http", "https", "mailto", "file"}:
            raise ValueError("Only http, https, mailto, and file URLs can be opened.")
        if arguments:
            raise ValueError("Arguments are only supported when opening an application.")
        opener = shutil.which("xdg-open")
        if opener is None:
            raise RuntimeError("xdg-open is required to open paths and URLs.")
        return await start_program([opener, target], "the URL")

    executable = shutil.which(target)
    if executable is not None or (
        os.path.isabs(target) and os.access(target, os.X_OK)
    ):
        return await start_program([executable or target, *arguments], "the application")

    if os.path.exists(target):
        if arguments:
            raise ValueError("Arguments are only supported when opening an application.")
        opener = shutil.which("xdg-open")
        if opener is None:
            raise RuntimeError("xdg-open is required to open paths.")
        return await start_program([opener, target], "the path")

    raise ValueError(f"Application or path not found: {target}")


def current_media_state() -> dict[str, str]:
    playerctl = shutil.which("playerctl")
    if playerctl is None:
        return {
            "status": "unavailable",
            "detail": "Install playerctl to read playback status.",
        }

    try:
        players = subprocess.run(
            [playerctl, "-l"],
            capture_output=True,
            text=True,
            timeout=1,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return {"status": "unavailable", "detail": "Could not query media players."}
    if players.returncode and not players.stdout.strip():
        return {"status": "no_media"}

    sessions: list[dict[str, str]] = []
    for player in players.stdout.splitlines():
        player = player.strip()
        if not player:
            continue
        try:
            status_result = subprocess.run(
                [playerctl, "-p", player, "status"],
                capture_output=True,
                text=True,
                timeout=1,
                check=False,
            )
            if status_result.returncode:
                continue
            status = status_result.stdout.strip().lower()
            if status not in {"playing", "paused", "stopped"}:
                continue
            metadata_result = subprocess.run(
                [
                    playerctl,
                    "-p",
                    player,
                    "metadata",
                    "--format",
                    "{{title}}\t{{artist}}\t{{album}}",
                ],
                capture_output=True,
                text=True,
                timeout=1,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired):
            continue
        metadata = metadata_result.stdout.rstrip("\n").split("\t", 2)
        metadata.extend([""] * (3 - len(metadata)))
        sessions.append(
            {
                "status": status,
                "title": metadata[0],
                "artist": metadata[1],
                "album": metadata[2],
                "player": player,
            }
        )

    for preferred_status in ("playing", "paused", "stopped"):
        for session in sessions:
            if session["status"] == preferred_status:
                return session
    if players.stdout.strip():
        return {
            "status": "unavailable",
            "detail": "Could not read the active media player.",
        }
    return {"status": "no_media"}


async def adb_device_watcher(_: web.Application) -> None:
    adb = shutil.which("adb")
    if adb is None:
        return

    active_devices: set[str] = set()
    unauthorized_devices: set[str] = set()
    last_errors: dict[str, str] = {}
    while True:
        try:
            process = await asyncio.create_subprocess_exec(
                adb,
                "devices",
                "-l",
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, stderr = await asyncio.wait_for(process.communicate(), timeout=3)
            if process.returncode:
                raise RuntimeError(stderr.decode("utf-8", errors="replace").strip())
            device_states = {
                fields[0]: fields[1]
                for line in stdout.decode("utf-8", errors="replace").splitlines()[1:]
                if len(fields := line.split()) >= 2
            }
            devices = {serial for serial, state in device_states.items() if state == "device"}
            unauthorized = {
                serial for serial, state in device_states.items() if state == "unauthorized"
            }
            if unauthorized - unauthorized_devices:
                print(
                    "Accept the USB debugging prompt on the Android phone to enable wired pairing.",
                    file=sys.stderr,
                )
            unauthorized_devices = unauthorized
            active_devices.intersection_update(devices)
            for serial in sorted(devices - active_devices):
                reverse = await asyncio.create_subprocess_exec(
                    adb,
                    "-s",
                    serial,
                    "reverse",
                    f"tcp:{PORT}",
                    f"tcp:{PORT}",
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                )
                _, reverse_error = await asyncio.wait_for(reverse.communicate(), timeout=3)
                if reverse.returncode:
                    detail = reverse_error.decode("utf-8", errors="replace").strip()
                    if last_errors.get(serial) != detail:
                        print(f"Could not enable USB for an Android device: {detail}", file=sys.stderr)
                    last_errors[serial] = detail
                    continue
                active_devices.add(serial)
                last_errors.pop(serial, None)
                print("USB connection ready for an Android device.")
        except (OSError, RuntimeError, asyncio.TimeoutError) as error:
            detail = str(error) or "ADB command timed out."
            if last_errors.get("adb") != detail:
                print(f"USB auto-connect could not check ADB: {detail}", file=sys.stderr)
            last_errors["adb"] = detail
        await asyncio.sleep(2)


async def start_adb_watcher(app: web.Application) -> None:
    if shutil.which("adb") is None:
        print("ADB not found. USB auto-connect is unavailable; Wi-Fi pairing still works.")
        return
    app[ADB_WATCHER_KEY] = asyncio.create_task(adb_device_watcher(app))


async def stop_adb_watcher(app: web.Application) -> None:
    watcher = app.get(ADB_WATCHER_KEY)
    if watcher is not None:
        watcher.cancel()
        await asyncio.gather(watcher, return_exceptions=True)


async def send_json(
    ws: web.WebSocketResponse, payload: dict[str, Any]
) -> None:
    if not ws.closed:
        await ws.send_json(payload)


async def foreground_watcher(
    ws: web.WebSocketResponse, initial_title: str
) -> None:
    title = initial_title
    while not ws.closed:
        await asyncio.sleep(0.75)
        current_title = await asyncio.to_thread(active_window_title)
        if current_title != title:
            title = current_title
            await send_json(ws, {"type": "foreground", "title": title})


async def media_watcher(ws: web.WebSocketResponse) -> None:
    previous_state: dict[str, str] | None = None
    while not ws.closed:
        state = await asyncio.to_thread(current_media_state)
        if state != previous_state:
            await send_json(ws, {"type": "media_state", **state})
            previous_state = state
        await asyncio.sleep(1)


async def websocket_handler(request: web.Request) -> web.WebSocketResponse:
    global paired_client

    ws = web.WebSocketResponse(
        heartbeat=20,
        max_msg_size=4096,
        compress=False,
    )
    await ws.prepare(request)

    client_ip = request.remote or "unknown"
    if paired_client is not None and not paired_client.closed:
        await send_json(ws, {"type": "error", "message": "A phone is already paired."})
        await ws.close(code=1008, message=b"Only one phone may be paired")
        return ws

    await send_json(ws, {"type": "pair_required"})
    paired = False
    watchers: list[asyncio.Task[None]] = []
    try:
        async for message in ws:
            if message.type != web.WSMsgType.TEXT:
                if message.type == web.WSMsgType.ERROR:
                    break
                continue

            try:
                payload = json.loads(message.data)
            except json.JSONDecodeError:
                await send_json(ws, {"type": "error", "message": "Invalid JSON message."})
                continue

            if not isinstance(payload, dict):
                await send_json(ws, {"type": "error", "message": "Invalid message shape."})
                continue

            if not paired:
                if payload.get("type") != "pair":
                    await send_json(ws, {"type": "error", "message": "Enter the pairing PIN first."})
                    continue
                if failed_pairings[client_ip] >= 5:
                    await send_json(ws, {"type": "error", "message": "Too many pairing attempts from this device. Restart the companion to try again."})
                    await ws.close(code=1008, message=b"Pairing attempt limit reached")
                    break
                if payload.get("pin") != PAIRING_PIN:
                    failed_pairings[client_ip] += 1
                    await send_json(ws, {"type": "error", "message": "That pairing PIN is incorrect."})
                    continue

                async with pairing_lock:
                    if paired_client is not None and not paired_client.closed:
                        await send_json(
                            ws,
                            {"type": "error", "message": "A phone is already paired."},
                        )
                        await ws.close(
                            code=1008, message=b"Only one phone may be paired"
                        )
                        break
                    paired = True
                    paired_client = ws
                title = await asyncio.to_thread(active_window_title)
                await send_json(
                    ws,
                    {
                        "type": "paired",
                        "platform": "Linux / X11",
                        "title": title,
                    },
                )
                watchers.append(asyncio.create_task(foreground_watcher(ws, title)))
                watchers.append(asyncio.create_task(media_watcher(ws)))
                continue

            if payload.get("type") == "action":
                action_id = payload.get("action_id")
                if not isinstance(action_id, (str, int)) or len(str(action_id)) > 80:
                    action_id = None
                try:
                    action_result = await dispatch_action(payload.get("action"))
                except (ValueError, RuntimeError) as error:
                    await send_json(
                        ws,
                        {
                            "type": "action_result",
                            "ok": False,
                            "action_id": action_id,
                            "message": str(error),
                        },
                    )
                    continue
                await send_json(
                    ws,
                    {
                        "type": "action_result",
                        "ok": True,
                        "action_id": action_id,
                        "key": action_result,
                    },
                )
            elif payload.get("type") == "ping":
                await send_json(ws, {"type": "pong"})
            else:
                await send_json(ws, {"type": "error", "message": "That message type is not supported."})
    finally:
        for watcher in watchers:
            watcher.cancel()
        if watchers:
            await asyncio.gather(*watchers, return_exceptions=True)
        if paired_client is ws:
            paired_client = None
        await ws.close()
    return ws


async def health_handler(_: web.Request) -> web.Response:
    return web.json_response({"status": "ok"})


async def usb_pairing_handler(request: web.Request) -> web.Response:
    try:
        remote = ipaddress.ip_address(request.remote or "")
    except ValueError:
        raise web.HTTPForbidden(text="USB pairing is available only through a local ADB reverse connection.")
    if not remote.is_loopback:
        raise web.HTTPForbidden(text="USB pairing is available only through a local ADB reverse connection.")
    return web.json_response({"pin": PAIRING_PIN})


def create_app() -> web.Application:
    app = web.Application(client_max_size=16 * 1024)
    app.router.add_get("/health", health_handler)
    app.router.add_get("/usb-pairing", usb_pairing_handler)
    app.router.add_get("/ws", websocket_handler)
    app.on_startup.append(start_adb_watcher)
    app.on_cleanup.append(stop_adb_watcher)
    return app


def print_pairing_qr(address: str) -> None:
    payload = json.dumps(
        {"type": "macropad-pair", "address": address, "pin": PAIRING_PIN},
        separators=(",", ":"),
    )
    qr = qrcode.QRCode(box_size=1, border=2)
    qr.add_data(payload)
    qr.make(fit=True)
    qr.print_ascii(out=sys.stdout, tty=sys.stdout.isatty(), invert=True)


def main() -> None:
    input_tool = "ydotool" if wayland_session() else "xdotool"
    if not shutil.which(input_tool):
        raise SystemExit(f"{input_tool} was not found. Install it to control desktop shortcuts.")
    address = lan_address()
    print(f"Companion address: http://{address}:{PORT}")
    print(f"Pairing PIN: {PAIRING_PIN}")
    print("Scan this QR code from MacroPad to pair over Wi-Fi:")
    print_pairing_qr(f"http://{address}:{PORT}")
    print("Keep Wi-Fi pairing on a trusted private network.")
    print("Connect an Android phone with USB debugging enabled for automatic wired pairing.")
    web.run_app(create_app(), host="0.0.0.0", port=PORT, print=None)


if __name__ == "__main__":
    main()
