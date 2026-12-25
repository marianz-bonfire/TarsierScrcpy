<p align="center">
  <img src="public/logo.svg" width="88" alt="TarsierScrcpy logo">
</p>

<h1 align="center">TarsierScrcpy</h1>

<p align="center">Mirror, control and debug Android devices from your browser.</p>

TarsierScrcpy runs [scrcpy](https://github.com/Genymobile/scrcpy) in a web page. No app is installed on the phone, and its screen, apps and files stay between the phone and your browser unless you choose to share.

**Open it: <https://marianz-bonfire.github.io/TarsierScrcpy/>**

## Features

| Area | What you can do |
| --- | --- |
| Screen | Low-latency H.264 or H.265 video, device sound, rotation, full screen, display off while mirroring |
| Control | Mouse, touch, scroll, keyboard, two-way clipboard |
| Capture | PNG screenshots and lossless-copy MKV recordings with sound |
| Apps | Real names and icons in a list or grid; search, open, stop, disable, clear, uninstall, export, install (including split APKs) |
| Files | Browse, upload, download, rename, delete, create folders |
| Debugging | ADB shell, live Logcat with search and export, device details, restart menu |
| Sharing | Send a link so others can watch in their browser, with optional control |
| Connection | USB with automatic reconnect, or Wi-Fi through a small local bridge |

## Requirements

- Chrome, Edge or another Chromium browser on a computer. Firefox and Safari have no WebUSB.
- Android 5 or later. Sound needs Android 11 or later.

## Connect by USB

1. On the phone, open **Settings > About phone** and tap **Build number** seven times.
2. Turn on **USB debugging** in **Developer options**.
3. Plug the phone in, open TarsierScrcpy and choose **Connect by USB**.
4. Accept the debugging prompt on the phone.

If the phone is reported as in use, another ADB program holds it. Close Android Studio or run `adb kill-server`.

## Connect by Wi-Fi

Browsers cannot open the raw network connections that ADB uses, so a small bridge runs on your computer:

```bash
npm install
npm run bridge
```

Then turn on network debugging, either with **Overview > Go wireless** while the phone is connected by USB, or with `adb tcpip 5555`. Choose **Connect by Wi-Fi** and enter the phone's address.

The bridge listens only on your own computer, accepts only TarsierScrcpy pages, and connects only to private network addresses. To allow a copy hosted elsewhere, run `npm run bridge -- --origin https://example.com`.

The pairing-code **Wireless debugging** option in Android 11 and later uses a different, encrypted protocol that is not supported.

## Controls

| Input | Action |
| --- | --- |
| Left click, touch | Tap and drag |
| Right click | Back |
| Middle click | Home |
| Wheel | Scroll |
| Ctrl+V or Cmd+V | Paste into the phone |
| Drop an APK on the screen | Install it |
| Drop any other file on the screen | Copy it to Download |

Click the mirrored screen first to send it keyboard input.

## Development

Requires Node.js 22.12 or later.

```bash
npm install
npm run dev      # start the app
npm test         # unit tests
npm run lint
npm run build    # output in dist/
npm run build:helper   # only after changing helper/AppDetails.java
```

The app is plain JavaScript with Vue 3, Pinia, Vuetify and Vite. The one exception is `helper/AppDetails.java`: only code running on the phone can read app icons. Its compiled copy is in `src/assets`; rebuilding it needs a JDK (`JAVA_HOME`) and the Android SDK (`ANDROID_HOME`).

```text
bridge/           Wi-Fi bridge (Node.js)
helper/           Java program that reads app names and icons on the phone
src/services/     ADB, scrcpy, recording, packages, files
src/stores/       Pinia stores: device, mirror, share, settings, ui
src/components/   Interface
src/views/        Device view and shared screen view
tests/            Unit tests
```

Pushing to `main` tests, builds and publishes to GitHub Pages. To host it under another path, set `BASE_PATH` when building.

Sharing uses the public PeerJS signalling server and public STUN servers. Viewers on strict networks may need a TURN relay; see [.env.example](.env.example).

## License and credits

Released under the [Apache License 2.0](LICENSE).

TarsierScrcpy is a modified version of [PandaScrcpy](https://github.com/PandaTestGrid/PandaScrcpy), rewritten in JavaScript with a new interface. It builds on [scrcpy](https://github.com/Genymobile/scrcpy) by Genymobile and [Tango](https://github.com/yume-chan/ya-webadb) by yume-chan.
