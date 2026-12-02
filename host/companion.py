#!/usr/bin/env python3
"""Wi-Fi companion for the MacroPad Expo client (Linux/X11)."""

from __future__ import annotations

import asyncio
import json
import secrets
import shutil
import socket
import subprocess
from collections import defaultdict
from typing import Any

from aiohttp import web


PORT = 8765
PAIRING_PIN = f"{secrets.randbelow(1_000_000):06d}"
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


async def dispatch_action(action: Any) -> str:
    if not isinstance(action, dict):
        raise ValueError("The action payload is invalid.")

    kind = action.get("kind")
    if kind == "hotkey":
        keys = shortcut_keys(action.get("shortcut"))
    elif kind == "media":
        media_action = action.get("action")
        key = MEDIA_KEYS.get(media_action) if isinstance(media_action, str) else None
        if key is None:
            raise ValueError("That media action is not supported.")
        keys = [key]
    else:
        raise ValueError("That action type is not supported.")

    xdotool = shutil.which("xdotool")
    if xdotool is None:
        raise RuntimeError("xdotool is required to send desktop actions.")

    try:
        process = await asyncio.create_subprocess_exec(
            xdotool,
            "key",
            "--clearmodifiers",
            "+".join(keys),
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.PIPE,
        )
    except OSError as error:
        raise RuntimeError(f"Could not start xdotool: {error}") from error
    _, stderr = await process.communicate()
    if process.returncode:
        detail = stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(detail or "xdotool could not send that shortcut.")
    return "+".join(keys)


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
    watcher: asyncio.Task[None] | None = None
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
                watcher = asyncio.create_task(foreground_watcher(ws, title))
                continue

            if payload.get("type") == "action":
                try:
                    key_sequence = await dispatch_action(payload.get("action"))
                except (ValueError, RuntimeError) as error:
                    await send_json(ws, {"type": "error", "message": str(error)})
                    continue
                await send_json(ws, {"type": "action_result", "ok": True, "key": key_sequence})
            elif payload.get("type") == "ping":
                await send_json(ws, {"type": "pong"})
            else:
                await send_json(ws, {"type": "error", "message": "That message type is not supported."})
    finally:
        if watcher is not None:
            watcher.cancel()
            await asyncio.gather(watcher, return_exceptions=True)
        if paired_client is ws:
            paired_client = None
        await ws.close()
    return ws


async def health_handler(_: web.Request) -> web.Response:
    return web.json_response({"status": "ok"})


def create_app() -> web.Application:
    app = web.Application(client_max_size=16 * 1024)
    app.router.add_get("/health", health_handler)
    app.router.add_get("/ws", websocket_handler)
    return app


def main() -> None:
    if not shutil.which("xdotool"):
        raise SystemExit(
            "xdotool was not found. Install it to control desktop shortcuts."
        )
    address = lan_address()
    print(f"Companion address (enter this in the phone app): http://{address}:{PORT}")
    print(f"Pairing PIN: {PAIRING_PIN}")
    print("Keep this companion on a trusted private network.")
    web.run_app(create_app(), host="0.0.0.0", port=PORT, print=None)


if __name__ == "__main__":
    main()
