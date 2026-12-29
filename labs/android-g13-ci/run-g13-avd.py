#!/usr/bin/env python3
"""Strict Android UI Automator G13 evidence. Disposable offline AVD, synthetic APK only.

No accessibility-service setting, CDP, user account, actual books or production.
An absent WebView accessibility tree is FAIL, not a visual fallback PASS.
"""
import argparse, hashlib, json, pathlib, re, signal, struct, subprocess, time, uuid
import xml.etree.ElementTree as ET
import zipfile

PKG = "org.brick.bookhaven.nativegamelab57"
ACTIVITY = PKG + "/org.brick.bookhaven.r13.NativeGameLabActivity"
ROOM = ("Ajustes", "Sala", "Biblioteca", "Decorar", "Vestuario", "Mercado")
CHROME = ("Cerrar libro", "Índice", "Buscar texto", "Mis marcadores", "Ajustes de lectura", "Audiolibro")
READER = "Texto del libro"
PROFILES = (("portrait1", "0", "1.0"), ("landscape1", "1", "1.0"), ("portrait2", "0", "2.0"))


class EvidenceError(RuntimeError):
    pass


def require(condition, reason):
    if not condition:
        raise EvidenceError(reason)


def normalized(value):
    return " ".join(value.strip().split())


def parse_nodes(raw, package):
    require(len(raw) <= 2 * 1024 * 1024, "Accessibility dump too large")
    root = ET.fromstring(raw)
    require(root.tag == "hierarchy", "Unexpected accessibility XML root")
    return [n for n in root.iter("node") if n.get("package") == package]


def bounds(node):
    match = re.fullmatch(r"\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]", node.get("bounds", ""))
    if not match:
        return None
    x1, y1, x2, y2 = map(int, match.groups())
    return (x1, y1, x2, y2) if x2 > x1 and y2 > y1 else None


def labels(node):
    return {v for v in (normalized(node.get("text", "")),
                       normalized(node.get("content-desc", ""))) if v}


def inside(box, viewport):
    return box is not None and 0 <= box[0] < box[2] <= viewport[0] and 0 <= box[1] < box[3] <= viewport[1]


def named(node, name):
    actual = labels(node)
    return name in actual or (name == "Abrir libro" and any(
        v.startswith(name + ", ") or v.startswith(name + ". ") for v in actual))


def matches(nodes, name, viewport, clickable=False):
    return [n for n in nodes if named(n, name) and n.get("enabled") == "true"
            and inside(bounds(n), viewport) and (not clickable or n.get("clickable") == "true")]


def range_matches(nodes, name, viewport):
    # SeekBar is the actual Android role. A static caption is not the control;
    # permit the platform's appended numeric value, never arbitrary suffixes.
    pattern = re.compile(re.escape(name) + r"(?:[, :]+[0-9]+(?:[.,][0-9]+)?%?)?")
    return [n for n in nodes if n.get("class") == "android.widget.SeekBar"
            and n.get("enabled") == "true" and inside(bounds(n), viewport)
            and any(pattern.fullmatch(v) for v in labels(n))]


def slider_diagnostics(nodes, name):
    return [{"className": n.get("class"), "text": n.get("text", "")[:120],
             "description": n.get("content-desc", "")[:120], "bounds": n.get("bounds")}
            for n in nodes if n.get("class") == "android.widget.SeekBar"
            or any(name in v for v in labels(n))][:40]


def reachable_book(nodes, viewport, density):
    books=matches(nodes,"Abrir libro",viewport,clickable=True)
    nav=[matches(nodes,name,viewport,clickable=True) for name in ROOM[1:]]
    if len(books)!=1 or any(len(x)!=1 for x in nav): return None
    dock_top=min(bounds(x[0])[1] for x in nav)
    # Entire book target, not an arbitrary point, must sit above dock padding.
    if bounds(books[0])[3]+round(7*density/160)>dock_top:return None
    return books[0]


def inspect_labels(nodes, expected, viewport, density, actionable):
    result = {}
    for name in expected:
        found = matches(nodes, name, viewport, clickable=actionable)
        result[name] = {"matches": len(found)}
        if len(found) == 1:
            n = found[0]
            box = bounds(n)
            dp = [(box[2] - box[0]) * 160 / density, (box[3] - box[1]) * 160 / density]
            result[name].update(bounds=list(box), dp=[round(v, 1) for v in dp],
                                focused=n.get("focused") == "true",
                                className=n.get("class"),
                                below48dp=actionable and min(dp) < 48)
    return result


def stock_positive(nodes):
    return any(labels(n) and n.get("clickable") == "true" and n.get("enabled") == "true" and bounds(n)
               for n in nodes)


def synthetic_apk(apk, expected_sha, aapt2):
    require(re.fullmatch("[0-9a-f]{64}", expected_sha), "Invalid expected digest")
    require(hashlib.sha256(apk.read_bytes()).hexdigest() == expected_sha, "APK hash mismatch")
    info = subprocess.check_output([aapt2, "dump", "permissions", str(apk)], text=True, timeout=30)
    require(info.strip().splitlines() == ["package: " + PKG], "Not the zero-permission lab package")
    with zipfile.ZipFile(apk) as z:
        names = z.namelist()
        require(len(names) == len(set(names)) and z.testzip() is None, "Damaged or duplicate ZIP")
        require({n for n in names if n.startswith("assets/fixtures/")} == {
            "assets/fixtures/legacy.pdf", "assets/fixtures/legacy.txt",
            "assets/fixtures/new.pdf", "assets/fixtures/new.txt"}, "Unexpected fixture inventory")
        require({n for n in names if n.startswith("assets/assets/")} == {
            "assets/assets/r24/asset-manifest.json"}, "Private or unexpected art root")
        require({n for n in names if n.startswith("assets/motion-assets/")} == {
            "assets/motion-assets/flow-manifest.json"}, "Unexpected animation inventory")


def png_size(data):
    require(len(data) >= 24 and data.startswith(b"\x89PNG\r\n\x1a\n") and data[12:16] == b"IHDR",
            "Not a PNG screenshot")
    return struct.unpack(">II", data[16:24])


class Lab:
    def __init__(self, args):
        self.a = args
        self.base = [args.adb, "-P", str(args.adb_port), "-s", args.serial]
        self.report = {"scope": "synthetic disposable API35 user AVD; no TalkBack or physical-device claim",
                       "revision": args.revision, "apkSha256": args.sha256, "package": PKG,
                       "preflight": "NOT_RUN", "stockControl": "NOT_RUN", "profiles": [],
                       "restoration": "NOT_RUN"}
        self.original = {}
        self.changed = False
        self.viewport = None
        self.density = None
        self.profile_deadline = float("inf")

    def command(self, *args, binary=False, check=True, timeout=35):
        out = subprocess.run([*self.base, *args], check=check, stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE, timeout=timeout).stdout
        return out if binary else out.decode("utf-8", errors="replace").strip()

    def save(self):
        (self.a.report_dir / "report.json").write_text(json.dumps(self.report, ensure_ascii=False, indent=2) + "\n")

    def preflight(self):
        require(re.fullmatch(r"emulator-\d+", self.a.serial), "Physical-device serial refused")
        devices = subprocess.check_output([self.a.adb, "-P", str(self.a.adb_port), "devices"], text=True, timeout=35)
        lines = [line.split() for line in devices.splitlines()[1:] if line.strip()]
        require(lines == [[self.a.serial, "device"]], "Expected exactly one authorized emulator")
        require(self.command("emu", "avd", "name").splitlines()[0] == self.a.avd_name, "Unexpected AVD")
        props = {k: self.command("shell", "getprop", k) for k in (
            "ro.kernel.qemu", "sys.boot_completed", "ro.build.type", "ro.debuggable", "ro.build.version.sdk")}
        require(list(props.values()) == ["1", "1", "user", "0", "35"], "Expected API35 Google user emulator")
        require(self.command("shell", "settings", "get", "global", "airplane_mode_on") == "1",
                "AVD must already be in airplane mode")
        require(self.command("shell", "settings", "get", "global", "wifi_on") == "0",
                "AVD must already have Wi-Fi disabled")
        require(not self.command("shell", "pm", "path", PKG, check=False).startswith("package:"),
                "Refusing pre-existing lab data")
        density = re.findall(r"(?:Physical|Override) density:\s*(\d+)", self.command("shell", "wm", "density"))
        require(density and 120 <= int(density[-1]) <= 1000, "Invalid display density")
        self.density = int(density[-1])
        for key in ("accelerometer_rotation", "user_rotation", "font_scale"):
            self.original[key] = self.command("shell", "settings", "get", "system", key)
        require(all(re.fullmatch(r"null|\d+(?:\.\d+)?", value) for value in self.original.values()),
                "Unexpected original display setting")
        self.report.update(preflight="PASS", device=props, densityDpi=self.density,
                           originalSettings=self.original)

    def foreground(self):
        return any(PKG in line and re.search(r"(?i)resumedactivity|topresumedactivity", line)
                   for line in self.command("shell", "dumpsys", "activity", "activities").splitlines())

    def screenshot(self, name):
        require(self.foreground(), "Lab not foreground; screenshot suppressed")
        raw = self.command("exec-out", "screencap", "-p", binary=True, timeout=15)
        require(self.foreground(), "Foreground changed; screenshot suppressed")
        size = png_size(raw)
        (self.a.report_dir / (name + ".png")).write_bytes(raw)
        return {"sha256": hashlib.sha256(raw).hexdigest(), "px": list(size)}

    def dump(self, package):
        path = "/sdcard/bh-g13-" + uuid.uuid4().hex + ".xml"
        try:
            out = self.command("shell", "uiautomator", "dump", path, timeout=20)
            require("dumped to" in out, "UI Automator did not provide XML")
            return parse_nodes(self.command("shell", "cat", path, binary=True), package)
        finally:
            self.command("shell", "rm", "-f", path, check=False)

    def wait(self, predicate, package=PKG, seconds=45):
        end = min(time.monotonic() + seconds, self.profile_deadline)
        last = []
        while time.monotonic() < end:
            try:
                last = self.dump(package)
                if predicate(last):
                    return last
            except (subprocess.TimeoutExpired, subprocess.CalledProcessError, ET.ParseError, EvidenceError):
                pass
            time.sleep(1)
        return last

    def stock(self):
        self.command("shell", "am", "start", "-W", "-a", "android.settings.SETTINGS")
        nodes = self.wait(stock_positive, "com.android.settings", seconds=20)
        require(stock_positive(nodes), "UI Automator stock Settings positive control failed; no product conclusion")
        self.report["stockControl"] = "PASS"
        self.command("shell", "input", "keyevent", "HOME")

    def set_screen(self, rotation, scale):
        self.changed = True
        self.command("shell", "settings", "put", "system", "accelerometer_rotation", "0")
        self.command("shell", "settings", "put", "system", "user_rotation", rotation)
        self.command("shell", "settings", "put", "system", "font_scale", scale)
        for k, value in (("accelerometer_rotation", "0"), ("user_rotation", rotation), ("font_scale", scale)):
            require(float(self.command("shell", "settings", "get", "system", k)) == float(value),
                    "Android setting not applied: " + k)

    def wait_label(self, name, click=False, seconds=45):
        found = lambda n: len(matches(n, name, self.viewport, clickable=click)) == 1
        nodes = self.wait(found, seconds=seconds)
        require(found(nodes), "Expected one accessible " + ("clickable " if click else "") + "label: " + name)
        return matches(nodes, name, self.viewport, clickable=click)[0]

    def room_book(self):
        # AX bounds can include clipped content. Scroll the actual room until
        # the whole reading card is above the dock, then tap its real center.
        for attempt in range(4):
            nodes=self.wait(lambda n: reachable_book(n,self.viewport,self.density) is not None,seconds=6)
            book=reachable_book(nodes,self.viewport,self.density)
            if book is not None:
                self.book_reachability={"scrollAttempts":attempt,"bookBounds":list(bounds(book)),
                    "dockTop":min(bounds(matches(nodes,name,self.viewport,clickable=True)[0])[1] for name in ROOM[1:])}
                return book
            if attempt==3:break
            require(self.foreground(), "Lab lost foreground before room scroll")
            w,h=self.viewport
            self.command("shell","input","swipe",str(w//2),str(int(h*.70)),str(w//2),str(int(h*.30)),"400")
        raise EvidenceError("Reading card not fully reachable above dock")

    def tap(self, name):
        n = self.wait_label(name, click=True)
        x1, y1, x2, y2 = bounds(n)
        require(self.foreground(), "Lab lost foreground before action")
        self.command("shell", "input", "tap", str((x1+x2)//2), str((y1+y2)//2))

    def center_reader_tap(self, reader):
        x1, y1, x2, y2 = bounds(reader)
        require(self.foreground(), "Lab lost foreground")
        self.command("shell", "input", "tap", str((x1+x2)//2), str((y1+y2)//2))

    def has_chrome(self, nodes):
        return all(len(matches(nodes, name, self.viewport, clickable=True)) == 1 for name in CHROME)

    def has_no_chrome(self, nodes):
        return bool(nodes) and all(not matches(nodes, name, self.viewport, clickable=True) for name in CHROME)

    def keyboard_reader(self):
        # Android's input service injects actual Tab/Enter keys; no JS focus
        # or CDP. Accessibility keyboard focus is not TalkBack focus.
        trail = []
        for attempt in range(9):
            require(time.monotonic() < self.profile_deadline, "Profile budget exceeded")
            require(self.foreground(), "Lab lost foreground before keyboard input")
            nodes = self.dump(PKG)
            focused = [n for n in nodes if n.get("focused") == "true"]
            on_reader = any(READER in labels(n) for n in focused)
            trail.append({"step": attempt, "readerFocused": on_reader,
                          "focusedNodes": len(focused)})
            if on_reader:
                self.command("shell", "input", "keyevent", "KEYCODE_ENTER")
                after = self.wait(self.has_chrome, seconds=20)
                return {"result": "PASS" if self.has_chrome(after) else "FAIL", "trail": trail}
            if attempt < 8:
                self.command("shell", "input", "keyevent", "KEYCODE_TAB")
        return {"result": "FAIL", "trail": trail}

    def label_inventory(self, expected, action):
        predicate = lambda n: all(len(matches(n, name, self.viewport, clickable=action)) == 1 for name in expected)
        nodes = self.wait(predicate)
        return inspect_labels(nodes, expected, self.viewport, self.density, action)

    def profile(self, name, rotation, scale):
        row = {"profile": name, "rotation": rotation, "androidFontScale": scale,
               "result": "FAIL", "screens": {}, "steps": {}}
        self.report["profiles"].append(row)
        self.profile_deadline = time.monotonic() + 360
        try:
            self.command("shell", "am", "force-stop", PKG)
            self.set_screen(rotation, scale)
            start = self.command("shell", "am", "start", "-W", "-n", ACTIVITY)
            require("Error:" not in start and ("Status: ok" in start or "Complete" in start),
                    "Explicit launch failed")
            # NATIVE_GAME_READY is a visible lab-native authority label, NOT screenshot OCR.
            ready = self.wait(lambda n: any("NATIVE_GAME_READY" in labels(x) for x in n), seconds=90)
            row["screens"]["room"] = self.screenshot(name + "-room")
            self.viewport = tuple(row["screens"]["room"]["px"])
            if (self.viewport[0] > self.viewport[1]) != (rotation == "1"):
                row.update(result="NOT_RUN", reason="Requested orientation not realized; portrait policy not overridden")
                return
            require(any("NATIVE_GAME_READY" in labels(x) for x in ready), "Native room not ready")
            row["roomLabels"] = self.label_inventory(ROOM, action=True)
            require(all(v["matches"] == 1 for v in row["roomLabels"].values()),
                    "Room missing/ambiguous or clipped accessible controls")
            self.tap("Ajustes")
            self.wait_label("Cerrar", click=True)
            row["screens"]["settings"] = self.screenshot(name + "-settings")
            self.tap("Cerrar")
            self.wait_label("Sala", click=True)
            row["steps"]["settings_round_trip"] = "PASS"
            self.tap("Biblioteca")
            self.wait_label("TXT sintético", click=True)
            row["screens"]["library"] = self.screenshot(name + "-library")
            self.tap("Sala")
            book = self.room_book()
            row["bookLabel"] = inspect_labels([book], ["Abrir libro"], self.viewport, self.density, True)
            row["bookReachability"] = self.book_reachability.copy()
            row["steps"]["library_round_trip"] = "PASS"
            self.tap("Abrir libro")
            # Reader enters chrome-hidden. First require reader body semantics; if missing,
            # capture diagnostic screenshot but do not substitute OCR/coordinate-only evidence.
            reader = self.wait_label(READER)
            row["readerBody"] = inspect_labels([reader], [READER], self.viewport, self.density, False)
            row["screens"]["reader"] = self.screenshot(name + "-reader")
            hidden = self.wait(self.has_no_chrome, seconds=15)
            require(self.has_no_chrome(hidden), "Chrome unexpectedly visible at reader entry")
            row["keyboardReveal"] = self.keyboard_reader()
            shown = self.wait(self.has_chrome, seconds=5)
            if self.has_chrome(shown):
                self.center_reader_tap(self.wait_label(READER))
                hidden = self.wait(self.has_no_chrome, seconds=15)
                require(self.has_no_chrome(hidden), "Touch did not hide reader chrome")
            self.center_reader_tap(self.wait_label(READER))
            row["readerControls"] = self.label_inventory(CHROME, action=True)
            require(all(v["matches"] == 1 for v in row["readerControls"].values()),
                    "Missing/ambiguous or clipped reader actions")
            row["screens"]["readerControls"] = self.screenshot(name + "-reader-controls")
            self.tap("Ajustes de lectura")
            slider_nodes = self.wait(lambda n: len(range_matches(n, "Tamaño de letra", self.viewport)) == 1,
                                     seconds=20)
            row["sliderCandidates"] = slider_diagnostics(slider_nodes, "Tamaño de letra")
            slider = range_matches(slider_nodes, "Tamaño de letra", self.viewport)
            require(len(slider) == 1, "Expected one accessible SeekBar: Tamaño de letra")
            box = bounds(slider[0])
            row["fontSliderDp"] = [round((box[2]-box[0])*160/self.density, 1),
                                    round((box[3]-box[1])*160/self.density, 1)]
            self.wait_label("Ocultar panel", click=True)
            row["screens"]["readerSettings"] = self.screenshot(name + "-reader-settings")
            self.tap("Ocultar panel")
            self.tap("Mis marcadores")
            self.wait_label("Guardar marcador aquí", click=True)
            row["screens"]["marks"] = self.screenshot(name + "-markers")
            self.tap("Ocultar panel")
            self.tap("Cerrar libro")
            self.room_book()
            row["steps"]["reader_round_trip"] = "PASS"
            # Accessible action geometry is not equivalent to a touch hit-test;
            # visited controls were actually tapped and transitions checked above.
            row["smallActionTargets"] = [
                label for inv in (row["roomLabels"], row["bookLabel"], row["readerControls"])
                for label, observation in inv.items() if observation.get("below48dp")]
            require(row["keyboardReveal"]["result"] == "PASS", "Actual Android hardware-keyboard reveal failed")
            require(not row["smallActionTargets"], "Accessible node size below recommended 48dp")
            row["result"] = "PASS"
        except Exception as error:
            row["reason"] = str(error)[:300] if isinstance(error, EvidenceError) else type(error).__name__
            try:
                row["screens"]["failure"] = self.screenshot(name + "-failure")
            except Exception:
                row["failureScreenshot"] = "UNAVAILABLE"
        finally:
            self.profile_deadline = float("inf")
            self.save()

    def restore(self):
        if not self.changed:
            self.report["restoration"] = "NOT_NEEDED"
            return
        results = {}
        for key, value in self.original.items():
            try:
                if value == "null":
                    self.command("shell", "settings", "delete", "system", key)
                else:
                    self.command("shell", "settings", "put", "system", key, value)
                after = self.command("shell", "settings", "get", "system", key)
                results[key] = after == value or (after != "null" and value != "null" and float(after) == float(value))
            except Exception:
                results[key] = False
        self.report["restoredKeys"] = results
        self.report["restoration"] = "PASS" if len(results) == 3 and all(results.values()) else "FAIL"


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--adb", required=True)
    p.add_argument("--adb-port", type=int, required=True)
    p.add_argument("--aapt2", required=True)
    p.add_argument("--serial", required=True)
    p.add_argument("--avd-name", required=True)
    p.add_argument("--apk", required=True, type=pathlib.Path)
    p.add_argument("--report-dir", required=True, type=pathlib.Path)
    p.add_argument("--sha256", required=True)
    p.add_argument("--revision", required=True)
    args = p.parse_args()
    require(re.fullmatch("[0-9a-f]{40}", args.revision), "Exact source revision required")
    synthetic_apk(args.apk, args.sha256, args.aapt2)
    args.report_dir.mkdir(parents=True, exist_ok=False)
    lab = Lab(args)
    # A CI cancellation (SIGTERM) also enters finally. SIGKILL cannot be handled;
    # therefore this runner MUST remain confined to a disposable emulator.
    def stop(signum, _):
        raise KeyboardInterrupt("termination signal " + str(signum))
    signal.signal(signal.SIGTERM, stop)
    try:
        lab.preflight()
        lab.stock()
        require("Success" in lab.command("install", str(args.apk), timeout=90), "Lab install failed")
        installed = lab.command("shell", "pm", "path", PKG).removeprefix("package:")
        require(installed.startswith("/data/app/") and "\n" not in installed, "Unexpected installed APK path")
        require(lab.command("shell", "sha256sum", installed).split()[0] == args.sha256,
                "Installed APK hash mismatch")
        lab.report["installedSha256"] = args.sha256
        for name, rotation, scale in PROFILES:
            lab.profile(name, rotation, scale)
    except Exception as ex:
        lab.report["error"] = str(ex)[:300] if isinstance(ex, EvidenceError) else type(ex).__name__
    finally:
        lab.restore()
        lab.save()
    passed = lab.report["preflight"] == lab.report["stockControl"] == lab.report["restoration"] == "PASS"
    passed = passed and len(lab.report["profiles"]) == len(PROFILES) and all(
        x["result"] == "PASS" for x in lab.report["profiles"])
    print(json.dumps(lab.report, ensure_ascii=False))
    raise SystemExit(0 if passed else 1)


if __name__ == "__main__":
    main()
