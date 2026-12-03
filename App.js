import "./global.css";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { PortalHost } from "@rn-primitives/portal";
import { Ionicons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { NavigationBar } from "expo-navigation-bar";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Text } from "./components/ui/text";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { colors as COLORS } from "./lib/theme";

const STORAGE_KEY = "macropad.deck.v1";
const HOST_STORAGE_KEY = "macropad.host.v1";
const MACRO_VERSION = 2;
const PAD_ICONS = {
  save: "save-outline",
  undo: "arrow-undo-outline",
  redo: "arrow-redo-outline",
  copy: "copy-outline",
  paste: "clipboard-outline",
  find: "search-outline",
  "new-tab": "add-outline",
  "close-tab": "close-outline",
  "reopen-tab": "refresh-outline",
  address: "globe-outline",
  "find-page": "search-outline",
  refresh: "refresh-outline",
  palette: "color-wand-outline",
  "save-file": "save-outline",
  terminal: "terminal-outline",
  "editor-find": "search-outline",
  sidebar: "browsers-outline",
  "quick-open": "folder-open-outline",
  play: "play-outline",
  mute: "volume-mute-outline",
  "volume-up": "volume-high-outline",
  "volume-down": "volume-low-outline",
  select: "checkbox-outline",
  cut: "cut-outline",
  "save-as": "save-outline",
  "next-tab": "play-forward-outline",
  bookmark: "bookmark-outline",
  history: "time-outline",
  downloads: "download-outline",
  private: "eye-off-outline",
  duplicate: "copy-outline",
  comment: "chatbox-outline",
  format: "code-slash-outline",
  "go-line": "return-down-forward-outline",
};
const ALLOWED_MODIFIERS = new Set(["ctrl", "alt", "shift", "super"]);
const MEDIA_ACTIONS = [
  { id: "previous", label: "Previous", icon: "play-skip-back" },
  { id: "play_pause", label: "Play / pause", icon: "play" },
  { id: "next", label: "Next", icon: "play-skip-forward" },
  { id: "mute", label: "Mute", icon: "volume-mute" },
  { id: "volume_down", label: "Volume down", icon: "volume-low" },
  { id: "volume_up", label: "Volume up", icon: "volume-high" },
];
const ALLOWED_KEYS = new Set([
  ...Array.from({ length: 26 }, (_, index) => String.fromCharCode(97 + index)),
  ...Array.from({ length: 10 }, (_, index) => String(index)),
  ...Array.from({ length: 12 }, (_, index) => `f${index + 1}`),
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
]);

const DEFAULT_PROFILES = [
  {
    id: "general",
    name: "General",
    match: "",
    builtIn: true,
    pads: [
      { id: "save", label: "Save", shortcut: "Ctrl+S" },
      { id: "undo", label: "Undo", shortcut: "Ctrl+Z" },
      { id: "redo", label: "Redo", shortcut: "Ctrl+Shift+Z" },
      { id: "copy", label: "Copy", shortcut: "Ctrl+C" },
      { id: "paste", label: "Paste", shortcut: "Ctrl+V" },
      { id: "find", label: "Find", shortcut: "Ctrl+F" },
      { id: "select", label: "Select all", shortcut: "Ctrl+A" },
      { id: "cut", label: "Cut", shortcut: "Ctrl+X" },
      { id: "save-as", label: "Save as", shortcut: "Ctrl+Shift+S" },
      { id: "next-tab", label: "Next tab", shortcut: "Ctrl+Tab" },
    ],
  },
  {
    id: "browser",
    name: "Browser",
    match: "Chrome,Chromium,Firefox,Browser,Brave,Edge",
    builtIn: true,
    pads: [
      { id: "new-tab", label: "New tab", shortcut: "Ctrl+T" },
      { id: "close-tab", label: "Close tab", shortcut: "Ctrl+W" },
      { id: "reopen-tab", label: "Reopen tab", shortcut: "Ctrl+Shift+T" },
      { id: "address", label: "Address bar", shortcut: "Ctrl+L" },
      { id: "find-page", label: "Find on page", shortcut: "Ctrl+F" },
      { id: "refresh", label: "Reload page", shortcut: "Ctrl+R" },
      { id: "bookmark", label: "Bookmark", shortcut: "Ctrl+D" },
      { id: "history", label: "History", shortcut: "Ctrl+H" },
      { id: "downloads", label: "Downloads", shortcut: "Ctrl+J" },
      { id: "private", label: "Private window", shortcut: "Ctrl+Shift+N" },
    ],
  },
  {
    id: "code",
    name: "Code editor",
    match: "Visual Studio Code,VS Code,Code",
    builtIn: true,
    pads: [
      { id: "palette", label: "Command palette", shortcut: "Ctrl+Shift+P" },
      { id: "save-file", label: "Save file", shortcut: "Ctrl+S" },
      { id: "terminal", label: "Toggle terminal", shortcut: "Ctrl+grave" },
      { id: "editor-find", label: "Find", shortcut: "Ctrl+F" },
      { id: "sidebar", label: "Toggle sidebar", shortcut: "Ctrl+B" },
      { id: "quick-open", label: "Quick open", shortcut: "Ctrl+P" },
      { id: "duplicate", label: "Duplicate line", shortcut: "Alt+Shift+Down" },
      { id: "comment", label: "Toggle comment", shortcut: "Ctrl+slash" },
      { id: "format", label: "Format document", shortcut: "Alt+Shift+F" },
      { id: "go-line", label: "Go to line", shortcut: "Ctrl+G" },
    ],
  },
  {
    id: "media",
    name: "Media",
    match: "VLC,mpv,Spotify,Rhythmbox,YouTube,Media",
    builtIn: true,
    pads: [
      { id: "play", label: "Play / pause", shortcut: "Ctrl+Shift+Space" },
      { id: "mute", label: "Mute", shortcut: "Ctrl+M" },
      { id: "volume-up", label: "Volume up", shortcut: "Ctrl+Up" },
      { id: "volume-down", label: "Volume down", shortcut: "Ctrl+Down" },
    ],
  },
];

function createId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getMatchingProfile(profiles, title) {
  if (!title) return profiles.find((profile) => profile.id === "general") || profiles[0];
  const loweredTitle = title.toLocaleLowerCase();
  const customMatch = profiles.find((profile) => (
    !profile.builtIn
    && profile.match
    && profile.match.split(",").some((keyword) => (
      keyword.trim() && loweredTitle.includes(keyword.trim().toLocaleLowerCase())
    ))
  ));
  const builtInMatch = profiles.find((profile) => (
    profile.match
    && profile.match.split(",").some((keyword) => (
      keyword.trim() && loweredTitle.includes(keyword.trim().toLocaleLowerCase())
    ))
  ));
  return customMatch || builtInMatch || profiles.find((profile) => profile.id === "general") || profiles[0];
}

function validateShortcut(shortcut) {
  const tokens = shortcut.split("+").map((token) => token.trim().toLocaleLowerCase());
  if (!shortcut.trim() || tokens.some((token) => !token)) {
    return "Use a shortcut such as Ctrl+Shift+P.";
  }
  const modifiers = new Set();
  let key = false;
  for (const token of tokens) {
    if (ALLOWED_MODIFIERS.has(token)) {
      if (modifiers.has(token)) return "A shortcut cannot repeat a modifier.";
      modifiers.add(token);
    } else if (ALLOWED_KEYS.has(token) && !key) {
      key = true;
    } else {
      return "Use one supported key with optional Ctrl, Alt, Shift, or Super.";
    }
  }
  return key ? "" : "A shortcut needs one key after its modifiers.";
}

function PressButton({ children, onPress, style, textStyle, label, disabled, variant = "default" }) {
  return (
    <Button
      className="min-h-11 shadow-none"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={style}
      variant={variant}
    >
      {typeof children === "string" ? <Text style={textStyle}>{children}</Text> : children}
    </Button>
  );
}

function App() {
  const { width } = useWindowDimensions();
  const socketRef = useRef(null);
  const actionIdRef = useRef(0);
  const pendingActionsRef = useRef(new Map());
  const usbAttemptRef = useRef(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [view, setView] = useState("deck");
  const [config, setConfig] = useState({
    profiles: DEFAULT_PROFILES,
    activeProfile: "auto",
    macroVersion: MACRO_VERSION,
  });
  const [configReady, setConfigReady] = useState(false);
  const [editorProfile, setEditorProfile] = useState("general");
  const [foregroundTitle, setForegroundTitle] = useState("");
  const [connectionState, setConnectionState] = useState("offline");
  const [connectionLabel, setConnectionLabel] = useState("Not connected");
  const [connectionDetail, setConnectionDetail] = useState("Connect to your computer over Wi-Fi.");
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState("info");
  const [hostAddress, setHostAddress] = useState("");
  const [pairingPin, setPairingPin] = useState("");
  const [modalMode, setModalMode] = useState(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [qrScanned, setQrScanned] = useState(false);
  const [editingPadId, setEditingPadId] = useState(null);
  const [padLabel, setPadLabel] = useState("");
  const [padShortcut, setPadShortcut] = useState("");
  const [padKind, setPadKind] = useState("hotkey");
  const [padTarget, setPadTarget] = useState("");
  const [padArguments, setPadArguments] = useState("");
  const [padMediaAction, setPadMediaAction] = useState("play_pause");
  const [profileName, setProfileName] = useState("");
  const [profileMatch, setProfileMatch] = useState("");
  const [formError, setFormError] = useState("");
  const [mediaState, setMediaState] = useState({
    status: "unavailable",
    detail: "Connect to see playback status.",
  });

  const automaticProfile = useMemo(
    () => getMatchingProfile(config.profiles, foregroundTitle),
    [config.profiles, foregroundTitle],
  );
  const activeProfile = config.activeProfile === "auto"
    ? automaticProfile
    : config.profiles.find((profile) => profile.id === config.activeProfile) || automaticProfile;
  const selectedEditor = config.profiles.find((profile) => profile.id === editorProfile)
    || config.profiles[0];
  const landscapeLayout = width > 720;
  const padColumns = width > 1400 ? 6 : landscapeLayout ? 5 : width > 500 ? 4 : 3;
  const padAreaWidth = width - 32;
  const padWidth = Math.floor((padAreaWidth - (padColumns - 1) * 10) / padColumns);

  useEffect(() => {
    let active = true;
    async function loadSavedSettings() {
      try {
        const [savedDeck, savedHost] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY),
          AsyncStorage.getItem(HOST_STORAGE_KEY),
        ]);
        if (!active) return;
        if (savedDeck) {
          const parsed = JSON.parse(savedDeck);
          const validProfiles = Array.isArray(parsed.profiles)
            && parsed.profiles.length > 0
            && parsed.profiles.every((profile) => (
              typeof profile.id === "string"
              && typeof profile.name === "string"
              && typeof profile.match === "string"
              && Array.isArray(profile.pads)
              && profile.pads.every((pad) => (
                typeof pad.id === "string"
                && typeof pad.label === "string"
                && (
                  (pad.kind === undefined || pad.kind === "hotkey")
                    ? typeof pad.shortcut === "string"
                    : pad.kind === "open"
                      ? typeof pad.target === "string"
                      : pad.kind === "command"
                        ? typeof pad.command === "string"
                        : pad.kind === "media"
                          ? MEDIA_ACTIONS.some((action) => action.id === pad.action)
                          : false
                )
              ))
            ));
          if (!validProfiles) throw new Error("Saved deck data has an invalid shape.");
            const macroVersion = Number.isInteger(parsed.macroVersion) ? parsed.macroVersion : 1;
            const profiles = macroVersion < MACRO_VERSION
              ? parsed.profiles.map((profile) => {
                const defaults = DEFAULT_PROFILES.find((item) => item.id === profile.id);
                if (!defaults || profile.builtIn === false) return profile;
                const existingIds = new Set(profile.pads.map((pad) => pad.id));
                return {
                  ...profile,
                  pads: [
                    ...profile.pads,
                    ...defaults.pads.filter((pad) => !existingIds.has(pad.id)),
                  ],
                };
              })
              : parsed.profiles;
            setConfig({
              profiles,
              activeProfile: typeof parsed.activeProfile === "string" ? parsed.activeProfile : "auto",
              macroVersion: MACRO_VERSION,
            });
        }
        if (savedHost) setHostAddress(savedHost);
      } catch (error) {
        console.error("Could not load MacroPad settings.", error);
        setNotice("Saved settings could not be loaded. The built-in deck is still available.");
        setNoticeTone("error");
      } finally {
        if (active) setConfigReady(true);
      }
    }
    loadSavedSettings();
    return () => {
      active = false;
      socketRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (!configReady) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(config)).catch((error) => {
      console.error("Could not save the MacroPad deck.", error);
      setNotice("This phone could not save your deck changes.");
      setNoticeTone("error");
    });
  }, [config, configReady]);

  function showMessage(message, tone = "info") {
    setNotice(message);
    setNoticeTone(tone);
  }

  function handleHostMessage(socket, event) {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch (error) {
      console.error("The companion sent an invalid message.", error);
      showMessage("The computer companion sent a message this app could not read.", "error");
      return;
    }
    if (!message || typeof message.type !== "string") return;
    if (message.type === "pair_required") {
      socket.send(JSON.stringify({ type: "pair", pin: pairingPin.trim() }));
    } else if (message.type === "paired") {
      setForegroundTitle(typeof message.title === "string" ? message.title : "");
      setConnectionState("connected");
      setConnectionLabel("Connected");
      setConnectionDetail(`Connected to ${message.platform || "computer"}.`);
      setPairingPin("");
      setView("deck");
      showMessage("Computer connected.");
    } else if (message.type === "foreground") {
      setForegroundTitle(typeof message.title === "string" ? message.title : "");
    } else if (message.type === "media_state") {
      const statuses = new Set(["playing", "paused", "stopped", "no_media", "unavailable"]);
      if (!statuses.has(message.status)) {
        console.error("The companion sent an unsupported media status.", message.status);
        return;
      }
      setMediaState({
        status: message.status,
        title: typeof message.title === "string" ? message.title : "",
        artist: typeof message.artist === "string" ? message.artist : "",
        album: typeof message.album === "string" ? message.album : "",
        player: typeof message.player === "string" ? message.player : "",
        detail: typeof message.detail === "string" ? message.detail : "",
      });
    } else if (message.type === "error") {
      showMessage(message.message || "The companion reported an error.", "error");
      if ((message.message || "").toLocaleLowerCase().includes("pairing pin")) {
        setConnectionState("connecting");
        setConnectionLabel("PIN not accepted");
        setConnectionDetail(message.message);
      }
    } else if (message.type === "action_result") {
      const actionLabel = pendingActionsRef.current.get(message.action_id);
      pendingActionsRef.current.delete(message.action_id);
      if (message.ok) {
        showMessage(`${actionLabel || "Control"} sent.`);
      } else {
        showMessage(message.message || `Could not send ${actionLabel || "control"}.`, "error");
      }
    }
  }

  function connectToHost(address, pin, transport = "Wi-Fi") {
    let endpoint;
    try {
      const url = new URL(address);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      url.pathname = "/ws";
      url.search = "";
      url.hash = "";
      endpoint = url.toString();
    } catch (error) {
      showMessage(`That computer address is invalid: ${error.message}`, "error");
      return;
    }

    socketRef.current?.close();
    setConnectionState("connecting");
    setConnectionLabel("Connecting");
    setConnectionDetail(`Pairing over ${transport}.`);
    setMediaState({
      status: "unavailable",
      detail: "Waiting for computer.",
    });
    showMessage(`Connecting over ${transport}.`);
    const socket = new WebSocket(endpoint);
    let connectionFailed = false;
    socketRef.current = socket;
    socket.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        handleHostMessage(socket, event);
        return;
      }
      if (message?.type === "pair_required") {
        socket.send(JSON.stringify({ type: "pair", pin }));
        return;
      }
      handleHostMessage(socket, event);
    };
    socket.onerror = () => {
      connectionFailed = true;
      setConnectionState("offline");
      setConnectionLabel("Connection failed");
      setConnectionDetail(`Check the companion address and ${transport === "Wi-Fi" ? "Wi-Fi" : "the USB cable and USB debugging"}.`);
      showMessage(`Could not reach the computer over ${transport}.`, "error");
    };
    socket.onclose = () => {
      if (socketRef.current !== socket) return;
      socketRef.current = null;
      pendingActionsRef.current.clear();
      if (connectionFailed) return;
      setConnectionState("offline");
      setConnectionLabel("Not connected");
      setConnectionDetail("Connection closed. Reconnect from this screen.");
      setMediaState({
        status: "unavailable",
        detail: "Connect to see playback status.",
      });
    };
    if (transport === "Wi-Fi") AsyncStorage.setItem(HOST_STORAGE_KEY, address).catch((error) => {
      console.error("Could not save the companion address.", error);
      showMessage("The address could not be saved, but MacroPad will still try to connect.", "error");
    });
  }

  function connect() {
    const address = hostAddress.trim().replace(/\/+$/, "");
    if (!/^https?:\/\//i.test(address)) {
      showMessage("Computer address must start with http:// or https://.", "error");
      return;
    }
    if (!/^\d{6}$/.test(pairingPin.trim())) {
      showMessage("Enter the six-digit PIN shown in the companion QR code.", "error");
      return;
    }
    connectToHost(address, pairingPin.trim());
  }

  async function connectFromQr(data) {
    setScannerOpen(false);
    setQrScanned(false);
    try {
      const pairing = JSON.parse(data);
      if (
        pairing?.type !== "macropad-pair"
        || typeof pairing.address !== "string"
        || typeof pairing.pin !== "string"
        || !/^https?:\/\//i.test(pairing.address)
        || !/^\d{6}$/.test(pairing.pin)
      ) {
        throw new Error("This QR code is not a MacroPad pairing code.");
      }
      setHostAddress(pairing.address);
      setPairingPin(pairing.pin);
      connectToHost(pairing.address, pairing.pin);
    } catch (error) {
      showMessage(error.message || "Could not read the computer pairing QR code.", "error");
    }
  }

  async function openQrScanner() {
    const permission = cameraPermission?.granted
      ? cameraPermission
      : await requestCameraPermission();
    if (!permission?.granted) {
      showMessage("Allow camera access to scan the computer's pairing QR code.", "error");
      return;
    }
    setQrScanned(false);
    setScannerOpen(true);
  }

  useEffect(() => {
    if (!configReady || Platform.OS !== "android") return undefined;
    let active = true;
    async function discoverUsbCompanion() {
      if (usbAttemptRef.current || socketRef.current?.readyState === 0 || socketRef.current?.readyState === 1) return;
      usbAttemptRef.current = true;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1200);
      try {
        const response = await fetch("http://127.0.0.1:8765/usb-pairing", {
          signal: controller.signal,
        });
        if (!response.ok) return;
        const pairing = await response.json();
        if (!active || typeof pairing.pin !== "string" || !/^\d{6}$/.test(pairing.pin)) return;
        connectToHost("http://127.0.0.1:8765", pairing.pin, "USB");
      } catch {
        // USB discovery is best-effort; Wi-Fi pairing remains available.
      } finally {
        clearTimeout(timeout);
        usbAttemptRef.current = false;
      }
    }
    discoverUsbCompanion();
    const interval = setInterval(discoverUsbCompanion, 1800);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [configReady]);

  function sendAction(action) {
    if (socketRef.current?.readyState !== 1) {
      showMessage("Connect to your computer before sending controls.", "error");
      return;
    }
    const actionId = `${Date.now()}-${++actionIdRef.current}`;
    const actionLabel = action.kind === "media"
      ? action.action.replaceAll("_", " ")
      : action.kind === "open"
        ? action.target
        : action.kind === "command"
          ? action.command.split(/\s+/)[0]
          : action.shortcut;
    pendingActionsRef.current.set(actionId, actionLabel);
    try {
      socketRef.current.send(JSON.stringify({ type: "action", action_id: actionId, action }));
      showMessage(`Sending ${actionLabel}…`);
    } catch (error) {
      pendingActionsRef.current.delete(actionId);
      showMessage(`Could not send ${actionLabel}: ${error.message}`, "error");
    }
  }

  function openPadEditor(pad = null, profileId = editorProfile) {
    setEditorProfile(profileId);
    setEditingPadId(pad?.id || null);
    setPadLabel(pad?.label || "");
    setPadShortcut(pad?.shortcut || "");
    setPadKind(pad?.kind || "hotkey");
    setPadTarget(pad?.target || "");
    setPadArguments(pad?.arguments || "");
    setPadMediaAction(pad?.kind === "media" ? pad.action : "play_pause");
    if (pad?.kind === "command") setPadTarget(pad.command || "");
    setFormError("");
    setModalMode("pad");
  }

  function savePad() {
    const label = padLabel.trim();
    const shortcut = padShortcut.trim();
    const target = padTarget.trim();
    if (!label) {
      setFormError("Add a button label.");
      return;
    }
    let padAction;
    if (padKind === "hotkey") {
      if (!shortcut) {
        setFormError("Add a keyboard shortcut.");
        return;
      }
      const shortcutError = validateShortcut(shortcut);
      if (shortcutError) {
        setFormError(shortcutError);
        return;
      }
      padAction = { id: editingPadId || createId(), label, kind: "hotkey", shortcut };
    } else if (padKind === "open") {
      if (!target) {
        setFormError("Add an app name, path, or URL.");
        return;
      }
      padAction = {
        id: editingPadId || createId(),
        label,
        kind: "open",
        target,
        arguments: padArguments.trim(),
      };
    } else if (padKind === "command") {
      if (!target) {
        setFormError("Add a command to run.");
        return;
      }
      padAction = { id: editingPadId || createId(), label, kind: "command", command: target };
    } else {
      padAction = {
        id: editingPadId || createId(),
        label,
        kind: "media",
        action: padMediaAction,
      };
    }
    setConfig((current) => ({
      ...current,
      profiles: current.profiles.map((profile) => {
        if (profile.id !== editorProfile) return profile;
        const existing = profile.pads.some((item) => item.id === editingPadId);
        return {
          ...profile,
          pads: existing
            ? profile.pads.map((item) => item.id === editingPadId ? padAction : item)
            : [...profile.pads, padAction],
        };
      }),
    }));
    setModalMode(null);
    showMessage("Deck saved on this phone.");
  }

  function removePad(padId) {
    setConfig((current) => ({
      ...current,
      profiles: current.profiles.map((profile) => (
        profile.id === editorProfile
          ? { ...profile, pads: profile.pads.filter((pad) => pad.id !== padId) }
          : profile
      )),
    }));
    showMessage("Shortcut removed.");
  }

  function createProfile() {
    const name = profileName.trim();
    if (!name) {
      setFormError("Add a name for this profile.");
      return;
    }
    const profile = {
      id: createId(),
      name,
      match: profileMatch.trim(),
      builtIn: false,
      pads: [],
    };
    setConfig((current) => ({ ...current, profiles: [...current.profiles, profile] }));
    setEditorProfile(profile.id);
    setModalMode(null);
    setProfileName("");
    setProfileMatch("");
    showMessage("Profile created. Add shortcuts to this deck.");
  }

  function renderHeader() {
    return (
      <View style={styles.topbar}>
        <View style={styles.brand}>
          <View style={styles.brandMark} accessibilityElementsHidden>
            <View style={styles.brandKey} />
            <View style={[styles.brandKey, styles.brandKeyDim]} />
            <View style={[styles.brandKey, styles.brandKeyDim]} />
            <View style={styles.brandKey} />
          </View>
          <Text style={styles.brandName}>MacroPad</Text>
        </View>
        <View style={styles.headerActions}>
          <View
            accessibilityLabel={connectionLabel}
            accessibilityRole="text"
            style={[
              styles.connectionDot,
              connectionState === "connected" && styles.connectedDot,
              connectionState === "connecting" && styles.connectingDot,
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={view === "edit" ? "Back to shortcuts" : "Edit macros"}
            onPress={() => setView(view === "edit" ? "deck" : "edit")}
            hitSlop={8}
            style={styles.headerButton}
          >
            <Ionicons name={view === "edit" ? "grid-outline" : "create-outline"} size={20} color={COLORS.muted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={view === "connect" ? "Back to shortcuts" : "Connect computer"}
            onPress={() => setView(view === "connect" ? "deck" : "connect")}
            hitSlop={8}
            style={styles.headerButton}
          >
            <Ionicons name={view === "connect" ? "grid-outline" : "qr-code-outline"} size={20} color={COLORS.muted} />
          </Pressable>
        </View>
      </View>
    );
  }

  function renderProfileChoices(profileValue, onChoose) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.profileChoices}>
        {profileValue !== undefined && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: profileValue === "auto" }}
            onPress={() => onChoose("auto")}
            style={[styles.profileChoice, profileValue === "auto" && styles.profileChoiceActive]}
          >
            <Text style={[styles.profileChoiceText, profileValue === "auto" && styles.profileChoiceTextActive]}>Auto</Text>
          </Pressable>
        )}
        {config.profiles.map((profile) => {
          const selected = profileValue === profile.id;
          return (
            <Pressable
              key={profile.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChoose(profile.id)}
              style={[styles.profileChoice, selected && styles.profileChoiceActive]}
            >
              <Text style={[styles.profileChoiceText, selected && styles.profileChoiceTextActive]}>{profile.name}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    );
  }

  function renderDeck() {
    const mediaStatusLabel = {
      playing: "Playing",
      paused: "Paused",
      stopped: "Stopped",
      no_media: "No media",
      unavailable: connectionState === "connected" ? "Status unavailable" : "Offline",
    }[mediaState.status] || "Status unavailable";
    const hasMediaDetails = Boolean(mediaState.title || mediaState.artist || mediaState.album);
    return (
      <ScrollView contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
        <View style={styles.shortcutToolbar}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Shortcuts</Text>
          <View style={styles.profilePicker}>
          {renderProfileChoices(config.activeProfile, (value) => {
            setConfig((current) => ({ ...current, activeProfile: value }));
          })}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add macro"
            onPress={() => openPadEditor(null, activeProfile.id)}
            hitSlop={8}
            style={styles.addMacroButton}
          >
            <Ionicons name="add" size={23} color={COLORS.primaryInk} />
          </Pressable>
        </View>
        <View style={styles.padGrid}>
          {activeProfile.pads.length === 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => openPadEditor(null, activeProfile.id)}
              style={styles.emptyState}
            >
              <Text style={styles.emptyStateText}>Add your first macro</Text>
            </Pressable>
          ) : activeProfile.pads.map((pad) => {
            const padKind = pad.kind || "hotkey";
            const detail = padKind === "hotkey"
              ? pad.shortcut
              : padKind === "media"
                ? (MEDIA_ACTIONS.find((action) => action.id === pad.action)?.label || "Media")
                : padKind === "open"
                  ? pad.target
                  : pad.command;
            const action = padKind === "hotkey"
              ? { kind: "hotkey", shortcut: pad.shortcut }
              : padKind === "media"
                ? { kind: "media", action: pad.action }
                : padKind === "open"
                  ? { kind: "open", target: pad.target, arguments: pad.arguments || "" }
                  : { kind: "command", command: pad.command };
            const icon = padKind === "open"
              ? "folder-open-outline"
              : padKind === "command"
                ? "terminal-outline"
                : padKind === "media"
                  ? "musical-notes-outline"
                  : PAD_ICONS[pad.id] || "flash-outline";
            return (
              <Button
                key={pad.id}
                className="flex-col items-start justify-between rounded-xl bg-card shadow-none"
                variant="secondary"
                accessibilityLabel={`${pad.label}, ${detail}. Long press to edit.`}
                onPress={() => sendAction(action)}
                onLongPress={() => openPadEditor(pad, activeProfile.id)}
                style={[styles.padButton, { width: padWidth }]}
              >
                <Ionicons name={icon} size={19} color={COLORS.accent} />
                <Text style={styles.padName} numberOfLines={1}>{pad.label}</Text>
                <Text style={styles.padShortcut} numberOfLines={1}>{detail}</Text>
              </Button>
            );
          })}
        </View>
        <View style={styles.mediaPanel}>
          <View style={styles.mediaInfo}>
            <View style={styles.mediaStatusRow}>
              <View
                style={[
                  styles.mediaStatusDot,
                  mediaState.status === "playing" && styles.mediaStatusPlaying,
                ]}
              />
              <Text style={styles.mediaStatusText}>{mediaStatusLabel}</Text>
              {mediaState.player ? <Text style={styles.mediaPlayer}>{mediaState.player}</Text> : null}
            </View>
            <Text style={styles.mediaTitle} numberOfLines={1}>
              {mediaState.title || (hasMediaDetails
                ? "Unknown track"
                : mediaState.status === "no_media"
                  ? "Nothing playing"
                  : mediaState.status === "playing"
                    ? "Playing audio"
                    : mediaState.status === "paused"
                      ? "Paused audio"
                      : "Media")}
            </Text>
            {hasMediaDetails ? (
              <Text style={styles.mediaDetails} numberOfLines={1}>
                {[mediaState.artist, mediaState.album].filter(Boolean).join(" · ")}
              </Text>
            ) : mediaState.detail ? (
              <Text style={styles.mediaDetails} numberOfLines={1}>{mediaState.detail}</Text>
            ) : null}
          </View>
          <View style={styles.mediaControls}>
            <MediaControl label="Previous track" action="previous" icon="play-skip-back" onPress={sendAction} />
            <MediaControl
              label={mediaState.status === "playing" ? "Pause" : "Play"}
              action="play_pause"
              icon={mediaState.status === "playing" ? "pause" : "play"}
              primary
              onPress={sendAction}
            />
            <MediaControl label="Next track" action="next" icon="play-skip-forward" onPress={sendAction} />
            <MediaControl label="Volume down" action="volume_down" icon="volume-low" onPress={sendAction} />
            <MediaControl label="Volume up" action="volume_up" icon="volume-high" onPress={sendAction} />
          </View>
        </View>
        <Text accessibilityLiveRegion="polite" style={[styles.notice, noticeTone === "error" && styles.noticeError]}>{notice}</Text>
      </ScrollView>
    );
  }

  function renderEditor() {
    return (
      <ScrollView contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
        <View style={[styles.titleRow, styles.editTitleRow]}>
          <View style={styles.titleCopy}>
            <Text accessibilityRole="header" style={styles.title}>Macros</Text>
          </View>
          <PressButton style={styles.primaryButton} textStyle={styles.primaryButtonText} onPress={() => openPadEditor(null, editorProfile)}>
            Add macro
          </PressButton>
        </View>
        {renderProfileChoices(editorProfile, setEditorProfile)}
        <PressButton variant="outline" style={styles.secondaryButton} textStyle={styles.secondaryButtonText} onPress={() => {
          setProfileName("");
          setProfileMatch("");
          setFormError("");
          setModalMode("profile");
        }}>
          New profile
        </PressButton>
        <View style={styles.editorList}>
          {selectedEditor.pads.map((pad) => (
            <View key={pad.id} style={styles.editorRow}>
              <View style={styles.editorCopy}>
                <Text style={styles.editorName} numberOfLines={1}>{pad.label}</Text>
                <Text style={styles.editorShortcut} numberOfLines={1}>
                  {(pad.kind || "hotkey") === "hotkey"
                    ? pad.shortcut
                    : pad.kind === "open"
                      ? pad.target
                      : pad.kind === "command"
                        ? pad.command
                        : MEDIA_ACTIONS.find((action) => action.id === pad.action)?.label}
                </Text>
              </View>
              <PressButton
                label={`Edit ${pad.label}`}
                variant="ghost"
                style={styles.rowAction}
                textStyle={styles.rowActionText}
                onPress={() => openPadEditor(pad)}
              >
                Edit
              </PressButton>
              <PressButton
                label={`Remove ${pad.label}`}
                variant="ghost"
                style={styles.rowAction}
                textStyle={styles.removeActionText}
                onPress={() => removePad(pad.id)}
              >
                Remove
              </PressButton>
            </View>
          ))}
          {selectedEditor.pads.length === 0 && (
            <Text style={styles.emptyState}>This deck has no shortcuts yet. Add one above.</Text>
          )}
        </View>
        <Text accessibilityLiveRegion="polite" style={[styles.notice, noticeTone === "error" && styles.noticeError]}>{notice}</Text>
      </ScrollView>
    );
  }

  function renderConnection() {
    return (
      <ScrollView contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
        <View style={styles.titleRow}>
          <View style={styles.titleCopy}>
            <Text style={styles.sectionLabel}>PAIR YOUR DEVICES</Text>
            <Text accessibilityRole="header" style={styles.title}>Connect to computer</Text>
            <Text style={styles.supportCopy}>USB connects automatically. Scan the companion QR code for Wi-Fi.</Text>
          </View>
        </View>
        <PressButton
          style={styles.scanButton}
          textStyle={styles.scanButtonText}
          onPress={openQrScanner}
        >
          <View style={styles.scanButtonContent}>
            <Ionicons name="scan-outline" size={20} color={COLORS.primaryInk} />
            <Text style={styles.scanButtonText}>Scan Wi-Fi QR code</Text>
          </View>
        </PressButton>
        <Text style={styles.methodDivider}>Or enter connection details</Text>
        <Text style={styles.fieldLabel}>Computer address</Text>
        <Input
          accessibilityLabel="Computer address"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          onChangeText={setHostAddress}
          placeholder="http://192.168.1.20:8765"
          placeholderTextColor={COLORS.faint}
          style={styles.input}
          value={hostAddress}
        />
        <Text style={styles.fieldHint}>Use the address printed by the computer companion.</Text>
        <Text style={styles.fieldLabel}>Pairing PIN</Text>
        <Input
          accessibilityLabel="Pairing PIN"
          autoCapitalize="none"
          autoComplete="one-time-code"
          keyboardType="number-pad"
          maxLength={6}
          onChangeText={setPairingPin}
          placeholder="6-digit PIN"
          placeholderTextColor={COLORS.faint}
          secureTextEntry
          style={styles.input}
          value={pairingPin}
        />
        <Text style={styles.fieldHint}>The temporary PIN is shown beside the companion QR code.</Text>
        <PressButton style={styles.connectButton} textStyle={styles.primaryButtonText} onPress={connect}>
          Connect
        </PressButton>
        <View style={styles.connectionInfo}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Connection status</Text>
          <Text style={styles.connectionDetail}>{connectionDetail}</Text>
          <Text style={styles.securityNote}>
            Use only on a trusted private Wi-Fi network. This first version does not encrypt local traffic.
          </Text>
        </View>
        <Text accessibilityLiveRegion="polite" style={[styles.notice, noticeTone === "error" && styles.noticeError]}>{notice}</Text>
      </ScrollView>
    );
  }

  function renderModal() {
    const isPad = modalMode === "pad";
    if (!modalMode) return null;
    return (
      <Modal
        animationType="fade"
        onRequestClose={() => setModalMode(null)}
        transparent
        visible
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
            >
            <View style={styles.modalTitleRow}>
              <Text accessibilityRole="header" style={styles.modalTitle}>
                {isPad ? editingPadId ? "Edit macro" : "Add macro" : "New profile"}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close dialog" onPress={() => setModalMode(null)} hitSlop={12}>
                <Text style={styles.closeIcon}>×</Text>
              </Pressable>
            </View>
            {isPad ? (
              <>
                <Text style={styles.modalFieldLabel}>Button label</Text>
                <Input
                  accessibilityLabel="Macro label"
                  maxLength={24}
                  onChangeText={setPadLabel}
                  placeholder="Name this button"
                  placeholderTextColor={COLORS.faint}
                  style={styles.modalInput}
                  value={padLabel}
                />
                <Text style={styles.modalFieldLabel}>Action</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.actionKinds}>
                  {[
                    { id: "hotkey", label: "Shortcut" },
                    { id: "open", label: "Open app/path" },
                    { id: "command", label: "Command" },
                    { id: "media", label: "Media" },
                  ].map((kind) => (
                    <Pressable
                      key={kind.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: padKind === kind.id }}
                      onPress={() => setPadKind(kind.id)}
                      style={[styles.actionKind, padKind === kind.id && styles.actionKindActive]}
                    >
                      <Text style={[styles.actionKindText, padKind === kind.id && styles.actionKindTextActive]}>
                        {kind.label}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
                {padKind === "hotkey" ? (
                  <>
                    <Text style={styles.modalFieldLabel}>Keyboard shortcut</Text>
                    <Input
                      accessibilityLabel="Keyboard shortcut"
                      autoCapitalize="words"
                      maxLength={48}
                      onChangeText={setPadShortcut}
                      placeholder="Ctrl+Shift+P"
                      placeholderTextColor={COLORS.faint}
                      style={styles.modalInput}
                      value={padShortcut}
                    />
                    <Text style={styles.fieldHint}>One key with optional Ctrl, Alt, Shift, or Super.</Text>
                  </>
                ) : padKind === "open" ? (
                  <>
                    <Text style={styles.modalFieldLabel}>App, path, or URL</Text>
                    <Input
                      accessibilityLabel="App, path, or URL"
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={1024}
                      onChangeText={setPadTarget}
                      placeholder="firefox, ~/Documents, https://example.com"
                      placeholderTextColor={COLORS.faint}
                      style={styles.modalInput}
                      value={padTarget}
                    />
                    <Text style={styles.modalFieldLabel}>App arguments</Text>
                    <Input
                      accessibilityLabel="Application arguments"
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={2048}
                      onChangeText={setPadArguments}
                      placeholder="Optional arguments"
                      placeholderTextColor={COLORS.faint}
                      style={styles.modalInput}
                      value={padArguments}
                    />
                  </>
                ) : padKind === "command" ? (
                  <>
                    <Text style={styles.modalFieldLabel}>Command and arguments</Text>
                    <Input
                      accessibilityLabel="Command and arguments"
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={2048}
                      onChangeText={setPadTarget}
                      placeholder='notify-send "Build finished"'
                      placeholderTextColor={COLORS.faint}
                      style={styles.modalInput}
                      value={padTarget}
                    />
                    <Text style={styles.fieldHint}>Runs directly; shell operators are not interpreted.</Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.modalFieldLabel}>Media action</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mediaActionChoices}>
                      {MEDIA_ACTIONS.map((action) => (
                        <Pressable
                          key={action.id}
                          accessibilityRole="button"
                          accessibilityState={{ selected: padMediaAction === action.id }}
                          onPress={() => setPadMediaAction(action.id)}
                          style={[styles.actionKind, padMediaAction === action.id && styles.actionKindActive]}
                        >
                          <Text style={[styles.actionKindText, padMediaAction === action.id && styles.actionKindTextActive]}>
                            {action.label}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </>
                )}
              </>
            ) : (
              <>
                <Text style={styles.modalFieldLabel}>Profile name</Text>
                <Input
                  accessibilityLabel="Profile name"
                  maxLength={24}
                  onChangeText={setProfileName}
                  placeholder="Profile name"
                  placeholderTextColor={COLORS.faint}
                  style={styles.modalInput}
                  value={profileName}
                />
                <Text style={styles.modalFieldLabel}>Active window contains</Text>
                <Input
                  accessibilityLabel="Active window match keywords"
                  autoCapitalize="none"
                  maxLength={80}
                  onChangeText={setProfileMatch}
                  placeholder="A window title keyword"
                  placeholderTextColor={COLORS.faint}
                  style={styles.modalInput}
                  value={profileMatch}
                />
                <Text style={styles.fieldHint}>Add comma-separated words, or leave blank for manual selection.</Text>
              </>
            )}
            <Text accessibilityLiveRegion="polite" style={styles.modalFormError}>{formError}</Text>
            <View style={styles.modalActions}>
              <PressButton variant="outline" style={styles.secondaryButton} textStyle={styles.secondaryButtonText} onPress={() => setModalMode(null)}>
                Cancel
              </PressButton>
              <PressButton style={styles.primaryButton} textStyle={styles.primaryButtonText} onPress={isPad ? savePad : createProfile}>
                {isPad ? "Save macro" : "Create profile"}
              </PressButton>
            </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    );
  }

  function renderQrScanner() {
    return (
      <Modal
        animationType="fade"
        onRequestClose={() => setScannerOpen(false)}
        visible={scannerOpen}
      >
        <View style={styles.scannerScreen}>
          <View style={styles.scannerHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close QR scanner"
              onPress={() => setScannerOpen(false)}
              style={styles.scannerClose}
            >
              <Ionicons name="close" size={26} color={COLORS.text} />
            </Pressable>
            <Text accessibilityRole="header" style={styles.scannerTitle}>Scan computer QR</Text>
          </View>
          <CameraView
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={qrScanned ? undefined : ({ data }) => {
              setQrScanned(true);
              connectFromQr(data);
            }}
            style={styles.camera}
          />
          <Text style={styles.scannerHint}>Point your camera at the QR code printed by MacroPad Companion.</Text>
        </View>
      </Modal>
    );
  }

  if (!configReady) {
    return (
      <SafeAreaProvider>
        <SafeAreaView className="dark flex-1" style={styles.safeArea}>
          <NavigationBar hidden />
          <StatusBar hidden barStyle="light-content" backgroundColor={COLORS.ground} />
          <View style={styles.loading}>
            <ActivityIndicator color={COLORS.accent} />
            <Text style={styles.loadingText}>Loading MacroPad</Text>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView className="dark flex-1" style={styles.safeArea}>
        <NavigationBar hidden />
        <StatusBar hidden barStyle="light-content" backgroundColor={COLORS.ground} />
        {renderHeader()}
        <View style={styles.body}>
          {view === "deck" ? renderDeck() : view === "edit" ? renderEditor() : renderConnection()}
        </View>
        {renderModal()}
        {renderQrScanner()}
        <PortalHost />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function MediaControl({ label, action, icon, primary, onPress }) {
  return (
    <Button
      size="icon"
      variant={primary ? "default" : "ghost"}
      className="shadow-none"
      accessibilityLabel={label}
      onPress={() => onPress({ kind: "media", action })}
      style={({ pressed }) => [
        styles.mediaButton,
        primary && styles.mediaPrimary,
        pressed && (primary ? styles.mediaPrimaryPressed : styles.mediaPressed),
      ]}
    >
      <Ionicons
        name={icon}
        size={primary ? 23 : 20}
        color={primary ? COLORS.primaryInk : COLORS.muted}
      />
    </Button>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.ground,
  },
  body: {
    flex: 1,
  },
  deckLandscape: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 20,
  },
  deckPrimary: {
    flex: 1,
  },
  deckAside: {
    width: 260,
  },
  topbar: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.rule,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  brandMark: {
    width: 22,
    height: 22,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 3,
    transform: [{ rotate: "-8deg" }],
  },
  brandName: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "650",
  },
  brandKey: {
    width: 9,
    height: 9,
    borderRadius: 2,
    backgroundColor: COLORS.accent,
  },
  brandKeyDim: {
    opacity: 0.58,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerButton: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  connectionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.faint,
  },
  connectedDot: {
    backgroundColor: COLORS.accent,
  },
  connectingDot: {
    backgroundColor: "#e6bc54",
  },
  connectionLabel: {
    color: COLORS.muted,
    fontSize: 12,
  },
  screenContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
  },
  shortcutToolbar: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 4,
  },
  profilePicker: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    marginBottom: 18,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 12,
  },
  titleCopy: {
    flex: 1,
  },
  sectionLabel: {
    marginBottom: 5,
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: "500",
  },
  title: {
    marginBottom: 4,
    color: COLORS.text,
    fontSize: 24,
    fontWeight: "650",
    letterSpacing: -0.5,
  },
  supportCopy: {
    maxWidth: 310,
    color: COLORS.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  profileChoices: {
    flexGrow: 1,
    gap: 6,
    paddingBottom: 2,
  },
  profileChoice: {
    minHeight: 34,
    justifyContent: "center",
    paddingHorizontal: 11,
    borderRadius: 6,
    backgroundColor: COLORS.surface,
  },
  profileChoiceActive: {
    backgroundColor: COLORS.active,
  },
  profileChoiceText: {
    color: COLORS.muted,
    fontSize: 11,
  },
  profileChoiceTextActive: {
    color: COLORS.text,
    fontWeight: "600",
  },
  sectionHeading: {
    minHeight: 32,
    marginTop: 4,
    marginBottom: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "600",
  },
  addMacroButton: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    backgroundColor: COLORS.primary,
  },
  padGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    gap: 8,
  },
  padButton: {
    minHeight: 76,
    padding: 9,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    justifyContent: "space-between",
  },
  padName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 17,
  },
  padShortcut: {
    color: COLORS.accent,
    fontSize: 10,
    fontVariant: ["tabular-nums"],
  },
  emptyState: {
    minHeight: 72,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
  },
  emptyStateText: {
    color: COLORS.muted,
    fontSize: 12,
  },
  mediaPanel: {
    minHeight: 78,
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  mediaControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  mediaInfo: {
    flex: 1,
    minWidth: 72,
    gap: 3,
  },
  mediaStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  mediaStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.faint,
  },
  mediaStatusPlaying: {
    backgroundColor: COLORS.accent,
  },
  mediaStatusText: {
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: "550",
  },
  mediaPlayer: {
    flexShrink: 1,
    color: COLORS.faint,
    fontSize: 10,
  },
  mediaTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "600",
  },
  mediaDetails: {
    color: COLORS.muted,
    fontSize: 10,
  },
  mediaButton: {
    width: 36,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 19,
  },
  mediaPrimary: {
    backgroundColor: COLORS.primary,
  },
  mediaPressed: {
    backgroundColor: COLORS.raised,
  },
  mediaPrimaryPressed: {
    backgroundColor: "#e6e6e6",
  },
  notice: {
    minHeight: 15,
    marginTop: 5,
    color: COLORS.muted,
    fontSize: 12,
  },
  noticeError: {
    color: COLORS.negative,
  },
  actionKinds: {
    gap: 6,
  },
  mediaActionChoices: {
    gap: 6,
  },
  actionKind: {
    minHeight: 34,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    backgroundColor: COLORS.raised,
  },
  actionKindActive: {
    backgroundColor: COLORS.primary,
  },
  actionKindText: {
    color: COLORS.muted,
    fontSize: 11,
  },
  actionKindTextActive: {
    color: COLORS.primaryInk,
    fontWeight: "600",
  },
  editTitleRow: {
    alignItems: "center",
  },
  primaryButton: {
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: COLORS.primary,
  },
  primaryButtonText: {
    color: COLORS.primaryInk,
    fontSize: 13,
    fontWeight: "650",
  },
  secondaryButton: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    backgroundColor: "transparent",
  },
  secondaryButtonText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "550",
  },
  fieldLabel: {
    marginTop: 16,
    marginBottom: 7,
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "550",
  },
  fieldHint: {
    marginTop: 6,
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  input: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#444444",
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    color: COLORS.text,
    fontSize: 14,
  },
  editorList: {
    marginTop: 12,
    gap: 8,
  },
  editorRow: {
    minHeight: 66,
    paddingVertical: 8,
    paddingLeft: 13,
    paddingRight: 7,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  editorCopy: {
    flex: 1,
    gap: 2,
  },
  editorName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "550",
  },
  editorShortcut: {
    color: COLORS.accent,
    fontSize: 12,
  },
  rowAction: {
    minWidth: 48,
    paddingHorizontal: 7,
  },
  rowActionText: {
    color: COLORS.muted,
    fontSize: 12,
  },
  removeActionText: {
    color: COLORS.negative,
    fontSize: 12,
  },
  connectButton: {
    minHeight: 44,
    marginTop: 20,
    borderRadius: 24,
    backgroundColor: COLORS.primary,
  },
  scanButton: {
    minHeight: 52,
    marginTop: 4,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
  },
  scanButtonContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  scanButtonText: {
    color: COLORS.primaryInk,
    fontSize: 14,
    fontWeight: "650",
  },
  methodDivider: {
    marginTop: 22,
    color: COLORS.muted,
    fontSize: 13,
  },
  connectionInfo: {
    marginTop: 24,
    paddingTop: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.rule,
    gap: 8,
  },
  connectionDetail: {
    color: COLORS.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  securityNote: {
    color: COLORS.faint,
    fontSize: 12,
    lineHeight: 18,
  },
  modalBackdrop: {
    flex: 1,
    padding: 16,
    backgroundColor: "rgba(0,0,0,0.78)",
    alignItems: "center",
    justifyContent: "center",
  },
  modalCard: {
    width: "100%",
    maxWidth: 440,
    maxHeight: "96%",
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
  },
  modalScroll: {
    flexShrink: 1,
  },
  modalScrollContent: {
    flexGrow: 1,
  },
  modalFieldLabel: {
    marginTop: 8,
    marginBottom: 4,
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "550",
  },
  modalInput: {
    minHeight: 38,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "#444444",
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    color: COLORS.text,
    fontSize: 14,
  },
  modalFormError: {
    minHeight: 12,
    marginTop: 4,
    color: COLORS.negative,
    fontSize: 12,
  },
  modalTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  modalTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "600",
  },
  closeIcon: {
    color: COLORS.muted,
    fontSize: 28,
    lineHeight: 32,
  },
  formError: {
    minHeight: 20,
    marginTop: 10,
    color: COLORS.negative,
    fontSize: 12,
  },
  modalActions: {
    marginTop: 4,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
  },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  loadingText: {
    color: COLORS.muted,
    fontSize: 13,
  },
  scannerScreen: {
    flex: 1,
    padding: 20,
    backgroundColor: COLORS.ground,
    justifyContent: "center",
  },
  scannerHeader: {
    minHeight: 52,
    marginBottom: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  scannerClose: {
    position: "absolute",
    left: 0,
    zIndex: 1,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  scannerTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "600",
  },
  camera: {
    width: "100%",
    maxWidth: 620,
    height: 300,
    alignSelf: "center",
    overflow: "hidden",
    borderRadius: 14,
  },
  scannerHint: {
    maxWidth: 420,
    marginTop: 18,
    alignSelf: "center",
    color: COLORS.muted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
});

export default App;
