# MMM-TapoCamera

Live video from a TP-Link **Tapo** camera (C560WS, C520WS, C210, ...) on your MagicMirror², using the camera's RTSP stream.

Browsers can't play RTSP, so the module runs `ffmpeg` on the mirror, converts the stream to MJPEG and serves it from MagicMirror's own web server. ffmpeg only runs while a screen is showing the module.

## 1. Enable RTSP on the camera

In the **Tapo app**: camera > Settings > Advanced Settings > **Camera Account** > create a username and password (this is *not* your TP-Link cloud login).
Then find the camera IP in the app (Device Info) or your router, and give it a fixed IP (DHCP reservation).

Check it works before using the module (VLC > Open Network Stream):

```
rtsp://USERNAME:PASSWORD@CAMERA_IP:554/stream2      (low quality, light)
rtsp://USERNAME:PASSWORD@CAMERA_IP:554/stream1      (full 2K quality, heavy)
```

## 2. Install ffmpeg on the mirror

```
sudo apt install ffmpeg
```

## 3. Install the module

Copy this folder to `MagicMirror/modules/MMM-TapoCamera`, add to `config/config.js`:

```js
{
  module: "MMM-TapoCamera",
  position: "top_right",
  config: {
    label: "Front door",
    ip: "192.168.1.50",
    username: "mycamerauser",
    password: "mycamerapass",
    stream: "stream2",
    displayWidth: "480px"
  }
}
```

Restart MagicMirror (`pm2 restart MagicMirror`).

### Keep the password out of config.js (recommended)

`config.js` is readable by any browser that opens the mirror page. Instead, create `modules/MMM-TapoCamera/cameras.json`:

```json
{ "cam1": { "ip": "192.168.1.50", "username": "mycamerauser", "password": "mycamerapass" } }
```

and leave `ip/username/password` out of `config.js`. The key (`cam1`) is the module's `id`.

## Options

| Option | Default | Description |
|---|---|---|
| `id` | `"cam1"` | Unique name per camera (needed for several cameras) |
| `ip`, `username`, `password` | | Camera address and Camera Account |
| `stream` | `"stream2"` | `stream2` low quality (recommended on a Pi), `stream1` 2K |
| `rtspUrl` | `""` | Full RTSP URL instead of ip/username/password |
| `label` | `""` | Caption with a red dot on the video |
| `header` | `""` | Module header |
| `width` | `640` | Pixel width of the converted stream |
| `displayWidth` | `"100%"` | CSS width in the module, e.g. `"480px"` |
| `fps` | `10` | Frames per second |
| `quality` | `5` | JPEG quality, 2 best ... 31 worst |
| `idleTimeout` | `10` | Seconds ffmpeg keeps running after the last viewer leaves |
| `ffmpegPath` | `"ffmpeg"` | Path to ffmpeg |
| `retryDelay` | `5` | Seconds before reconnecting after an error |

## Tips

- On a Raspberry Pi use `stream2`, `width: 640`, `fps: 10`. Raise them only if CPU stays low (`top`).
- If you see "Camera offline", test the RTSP URL in VLC first. Wrong Camera Account or IP is the usual cause.
- You can open `http://MIRROR_IP:8080/MMM-TapoCamera/cam1.mjpg` in a browser to test the video alone.
