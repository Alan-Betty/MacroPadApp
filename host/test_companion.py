import unittest
from unittest.mock import patch

from aiohttp.test_utils import TestClient, TestServer

import companion


class ShortcutValidationTests(unittest.TestCase):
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


class CompanionHttpTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = TestClient(TestServer(companion.create_app()))
        await self.client.start_server()

    async def asyncTearDown(self):
        await self.client.close()

    async def test_health_endpoint_reports_ready(self):
        response = await self.client.get("/health")
        self.assertEqual(response.status, 200)
        self.assertEqual(await response.json(), {"status": "ok"})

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
            self.assertEqual(response["type"], "error")
            await ws.close()


if __name__ == "__main__":
    unittest.main()
