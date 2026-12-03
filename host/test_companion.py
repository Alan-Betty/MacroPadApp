import io
import asyncio
import unittest
from contextlib import redirect_stdout
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from aiohttp.test_utils import TestClient, TestServer

import companion


class ShortcutValidationTests(unittest.TestCase):
    def test_pairing_qr_renders_with_tty_output(self):
        class TtyOutput(io.StringIO):
            def isatty(self):
                return True

        output = TtyOutput()
        with redirect_stdout(output):
            companion.print_pairing_qr("http://192.168.1.20:8765")
        self.assertIn("\x1b[", output.getvalue())

    def test_pairing_qr_renders_with_redirected_output(self):
        output = io.StringIO()
        with redirect_stdout(output):
            companion.print_pairing_qr("http://192.168.1.20:8765")
        self.assertTrue(output.getvalue().strip())

    def test_parses_modifier_and_key(self):
        self.assertEqual(
            companion.shortcut_keys("Ctrl+Shift+P"),
            ["ctrl", "shift", "p"],
        )

    def test_parses_named_key(self):
        self.assertEqual(
            companion.shortcut_keys("Ctrl+grave"),
            ["ctrl", "grave"],
        )

    def test_rejects_empty_or_unknown_keys(self):
        for shortcut in ("", "Ctrl", "Ctrl+Unknown", "Ctrl+P;rm"):
            with self.subTest(shortcut=shortcut):
                with self.assertRaises(ValueError):
                    companion.shortcut_keys(shortcut)

    def test_rejects_duplicate_modifiers(self):
        with self.assertRaisesRegex(ValueError, "repeat a modifier"):
            companion.shortcut_keys("Ctrl+Ctrl+P")

    def test_media_action_names_are_allow_listed(self):
        self.assertEqual(
            set(companion.MEDIA_KEYS),
            {"play_pause", "previous", "next", "volume_up", "volume_down", "mute"},
        )

    def test_play_pause_dispatches_the_linux_media_key(self):
        process = SimpleNamespace(
            returncode=0,
            communicate=AsyncMock(return_value=(b"", b"")),
        )
        async def create_process(*args, **kwargs):
            return process

        async def run_action():
            with patch.object(companion, "wayland_session", return_value=False):
                with patch.object(companion.shutil, "which", return_value="/usr/bin/xdotool"):
                    with patch.object(companion.asyncio, "create_subprocess_exec", side_effect=create_process) as run:
                        result = await companion.dispatch_action(
                            {"kind": "media", "action": "play_pause"}
                        )
            run.assert_awaited_once_with(
                "/usr/bin/xdotool",
                "key",
                "--clearmodifiers",
                "XF86AudioPlay",
                stdout=companion.asyncio.subprocess.DEVNULL,
                stderr=companion.asyncio.subprocess.PIPE,
            )
            return result

        self.assertEqual(asyncio.run(run_action()), "XF86AudioPlay")

    def test_wayland_shortcut_uses_modifier_and_key_press_release_codes(self):
        self.assertEqual(
            companion.wayland_key_sequence(companion.shortcut_keys("Ctrl+Shift+P")),
            ["29:1", "42:1", "25:1", "25:0", "42:0", "29:0"],
        )

    def test_builtin_macro_shortcuts_are_supported(self):
        shortcuts = (
            "Ctrl+Shift+Tab",
            "Ctrl+Shift+S",
            "Ctrl+slash",
            "Alt+Shift+Down",
        )
        for shortcut in shortcuts:
            with self.subTest(shortcut=shortcut):
                keys = companion.shortcut_keys(shortcut)
                self.assertTrue(all(key in companion.WAYLAND_KEY_CODES for key in keys))

    def test_wayland_play_pause_dispatches_ydotool_media_key(self):
        process = SimpleNamespace(
            returncode=0,
            communicate=AsyncMock(return_value=(b"", b"")),
        )

        async def create_process(*args, **kwargs):
            return process

        async def run_action():
            with patch.object(companion, "wayland_session", return_value=True):
                with patch.object(companion.shutil, "which", return_value="/usr/bin/ydotool"):
                    with patch.object(companion.asyncio, "create_subprocess_exec", side_effect=create_process) as run:
                        result = await companion.dispatch_action(
                            {"kind": "media", "action": "play_pause"}
                        )
            run.assert_awaited_once_with(
                "/usr/bin/ydotool",
                "key",
                "--key-delay",
                "0",
                "164:1",
                "164:0",
                stdout=companion.asyncio.subprocess.DEVNULL,
                stderr=companion.asyncio.subprocess.PIPE,
            )
            return result

        self.assertEqual(asyncio.run(run_action()), "XF86AudioPlay")

    def test_wayland_reports_missing_ydotool(self):
        async def run_action():
            with patch.object(companion, "wayland_session", return_value=True):
                with patch.object(companion.shutil, "which", return_value=None):
                    with self.assertRaisesRegex(RuntimeError, "ydotool is required"):
                        await companion.dispatch_action(
                            {"kind": "media", "action": "play_pause"}
                        )

        asyncio.run(run_action())

    def test_wayland_reports_missing_ydotoold(self):
        async def run_action():
            with patch.object(companion, "wayland_session", return_value=True):
                with patch.object(companion.shutil, "which", return_value="/usr/bin/ydotool"):
                    with patch.object(companion.os.path, "exists", return_value=False):
                        with self.assertRaisesRegex(RuntimeError, "ydotoold is not running"):
                            await companion.dispatch_action(
                                {"kind": "media", "action": "play_pause"}
                            )

        asyncio.run(run_action())

    def test_command_is_split_into_arguments_without_a_shell(self):
        async def run_action():
            with patch.object(companion.shutil, "which", return_value="/usr/bin/echo"):
                with patch.object(
                    companion,
                    "start_program",
                    new=AsyncMock(return_value="Started /usr/bin/echo."),
                ) as start:
                    result = await companion.dispatch_program_action(
                        {
                            "kind": "command",
                            "command": "echo 'done; touch should-not-run'",
                        }
                    )
            start.assert_awaited_once_with(
                ["/usr/bin/echo", "done; touch should-not-run"],
                "/usr/bin/echo",
            )
            return result

        self.assertEqual(asyncio.run(run_action()), "Started /usr/bin/echo.")

    def test_command_rejects_missing_executable_and_unclosed_quotes(self):
        async def run_missing():
            with patch.object(companion.shutil, "which", return_value=None):
                with self.assertRaisesRegex(ValueError, "Command not found"):
                    await companion.dispatch_program_action(
                        {"kind": "command", "command": "missing-macropad-command"}
                    )

        async def run_unclosed():
            with self.assertRaisesRegex(ValueError, "Could not parse command"):
                await companion.dispatch_program_action(
                    {"kind": "command", "command": "echo 'unfinished"}
                )

        asyncio.run(run_missing())
        asyncio.run(run_unclosed())

    def test_open_url_rejects_unsupported_schemes(self):
        async def run_action():
            with self.assertRaisesRegex(ValueError, "Only http, https"):
                await companion.dispatch_program_action(
                    {"kind": "open", "target": "javascript:alert(1)"}
                )

        asyncio.run(run_action())

    def test_open_url_uses_xdg_open_with_a_single_argument(self):
        async def run_action():
            with patch.object(companion.shutil, "which", return_value="/usr/bin/xdg-open"):
                with patch.object(
                    companion,
                    "start_program",
                    new=AsyncMock(return_value="Started the URL."),
                ) as start:
                    result = await companion.dispatch_program_action(
                        {"kind": "open", "target": "https://example.com/a?x=1&y=2"}
                    )
            start.assert_awaited_once_with(
                ["/usr/bin/xdg-open", "https://example.com/a?x=1&y=2"],
                "the URL",
            )
            return result

        self.assertEqual(asyncio.run(run_action()), "Started the URL.")

    def test_media_state_reports_real_player_status_and_metadata(self):
        results = [
            SimpleNamespace(returncode=0, stdout="spotify\n"),
            SimpleNamespace(returncode=0, stdout="Paused\n"),
            SimpleNamespace(
                returncode=0,
                stdout="Night Drive\tMira\tAfter Hours\n",
            ),
        ]
        with patch.object(companion.shutil, "which", return_value="/usr/bin/playerctl"):
            with patch.object(companion.subprocess, "run", side_effect=results) as run:
                state = companion.current_media_state()
        self.assertEqual(
            state,
            {
                "status": "paused",
                "title": "Night Drive",
                "artist": "Mira",
                "album": "After Hours",
                "player": "spotify",
            },
        )
        self.assertEqual(run.call_count, 3)

    def test_media_state_is_unavailable_when_playerctl_is_missing(self):
        with patch.object(companion.shutil, "which", return_value=None):
            self.assertEqual(
                companion.current_media_state(),
                {
                    "status": "unavailable",
                    "detail": "Install playerctl to read playback status.",
                },
            )

    def test_media_state_does_not_guess_when_a_listed_player_cannot_be_read(self):
        results = [
            SimpleNamespace(returncode=0, stdout="spotify\n"),
            SimpleNamespace(returncode=1, stdout=""),
        ]
        with patch.object(companion.shutil, "which", return_value="/usr/bin/playerctl"):
            with patch.object(companion.subprocess, "run", side_effect=results):
                self.assertEqual(
                    companion.current_media_state(),
                    {
                        "status": "unavailable",
                        "detail": "Could not read the active media player.",
                    },
                )


class AdbWatcherTests(unittest.IsolatedAsyncioTestCase):
    async def test_connected_device_gets_reverse_port_configured(self):
        reverse_ready = asyncio.Event()
        process = SimpleNamespace(
            returncode=0,
            communicate=AsyncMock(
                return_value=(b"List of devices attached\nserial-1 device usb:1-1\n", b"")
            ),
        )

        async def create_process(*args, **kwargs):
            if "reverse" in args:
                reverse_ready.set()
            return process

        with patch.object(companion.shutil, "which", return_value="/usr/bin/adb"):
            with patch.object(
                companion.asyncio,
                "create_subprocess_exec",
                side_effect=create_process,
            ) as run:
                watcher = asyncio.create_task(companion.adb_device_watcher(None))
                await asyncio.wait_for(reverse_ready.wait(), timeout=1)
                watcher.cancel()
                with self.assertRaises(asyncio.CancelledError):
                    await watcher
        run.assert_any_await(
            "/usr/bin/adb",
            "-s",
            "serial-1",
            "reverse",
            f"tcp:{companion.PORT}",
            f"tcp:{companion.PORT}",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )


class CompanionHttpTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.adb_start_patch = patch.object(companion, "start_adb_watcher", new=AsyncMock())
        self.adb_start_patch.start()
        self.client = TestClient(TestServer(companion.create_app()))
        await self.client.start_server()
        self.adb_start_patch.stop()

    async def asyncTearDown(self):
        await self.client.close()
        self.adb_start_patch.stop()

    async def test_health_endpoint_reports_ready(self):
        response = await self.client.get("/health")
        self.assertEqual(response.status, 200)
        self.assertEqual(await response.json(), {"status": "ok"})

    async def test_usb_pairing_endpoint_returns_pin_to_local_client(self):
        response = await self.client.get("/usb-pairing")
        self.assertEqual(response.status, 200)
        self.assertEqual(await response.json(), {"pin": companion.PAIRING_PIN})

    async def test_usb_pairing_endpoint_rejects_non_loopback_clients(self):
        with self.assertRaises(companion.web.HTTPForbidden):
            await companion.usb_pairing_handler(
                SimpleNamespace(remote="192.0.2.10")
            )

    async def test_requires_pairing_and_accepts_a_valid_pin(self):
        with patch.object(companion, "active_window_title", return_value="Test window"):
            ws = await self.client.ws_connect("/ws")
            self.assertEqual((await ws.receive_json())["type"], "pair_required")
            await ws.send_json({"type": "pair", "pin": "incorrect"})
            self.assertEqual((await ws.receive_json())["type"], "error")
            await ws.send_json({"type": "pair", "pin": companion.PAIRING_PIN})
            paired = await ws.receive_json()
            self.assertEqual(paired["type"], "paired")
            self.assertEqual(paired["title"], "Test window")
            await ws.close()

    async def test_pairing_streams_current_media_metadata_and_status(self):
        state = {
            "status": "paused",
            "title": "Night Drive",
            "artist": "Mira",
            "album": "After Hours",
            "player": "spotify",
        }
        with patch.object(companion, "active_window_title", return_value="Test window"):
            with patch.object(companion, "current_media_state", return_value=state):
                ws = await self.client.ws_connect("/ws")
                await ws.receive_json()
                await ws.send_json({"type": "pair", "pin": companion.PAIRING_PIN})
                await ws.receive_json()
                media = await ws.receive_json()
                self.assertEqual(
                    media,
                    {"type": "media_state", **state},
                )
                await ws.close()

    async def test_action_success_acknowledges_the_matching_action_id(self):
        with patch.object(companion, "active_window_title", return_value="Test window"):
            with patch.object(
                companion,
                "dispatch_action",
                new=AsyncMock(return_value="XF86AudioPlay"),
            ):
                ws = await self.client.ws_connect("/ws")
                await ws.receive_json()
                await ws.send_json({"type": "pair", "pin": companion.PAIRING_PIN})
                await ws.receive_json()
                await ws.send_json(
                    {
                        "type": "action",
                        "action_id": "tap-42",
                        "action": {"kind": "media", "action": "play_pause"},
                    }
                )
                response = await ws.receive_json()
                while response["type"] != "action_result":
                    response = await ws.receive_json()
                self.assertEqual(
                    response,
                    {
                        "type": "action_result",
                        "ok": True,
                        "action_id": "tap-42",
                        "key": "XF86AudioPlay",
                    },
                )
                await ws.close()

    async def test_action_error_is_reported_as_a_failed_action(self):
        with patch.object(companion, "active_window_title", return_value="Test window"):
            with patch.object(
                companion,
                "dispatch_action",
                new=AsyncMock(side_effect=RuntimeError("xdotool unavailable")),
            ):
                ws = await self.client.ws_connect("/ws")
                await ws.receive_json()
                await ws.send_json({"type": "pair", "pin": companion.PAIRING_PIN})
                await ws.receive_json()
                await ws.send_json(
                    {
                        "type": "action",
                        "action_id": "tap-43",
                        "action": {"kind": "media", "action": "play_pause"},
                    }
                )
                response = await ws.receive_json()
                while response["type"] != "action_result":
                    response = await ws.receive_json()
                self.assertEqual(response["type"], "action_result")
                self.assertFalse(response["ok"])
                self.assertEqual(response["action_id"], "tap-43")
                self.assertEqual(response["message"], "xdotool unavailable")
                await ws.close()

    async def test_rejects_non_allow_listed_action(self):
        with patch.object(companion, "active_window_title", return_value="Test window"):
            ws = await self.client.ws_connect("/ws")
            await ws.receive_json()
            await ws.send_json({"type": "pair", "pin": companion.PAIRING_PIN})
            await ws.receive_json()
            await ws.send_json(
                {
                    "type": "action",
                    "action": {"kind": "shell", "command": "not allowed"},
                }
            )
            response = await ws.receive_json()
            self.assertEqual(response["type"], "action_result")
            self.assertFalse(response["ok"])
            self.assertIn("supported", response["message"])
            await ws.close()


if __name__ == "__main__":
    unittest.main()
