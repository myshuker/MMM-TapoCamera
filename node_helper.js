/* MMM-TapoCamera node helper
 * Browsers can't play RTSP, so this pulls the camera's RTSP stream with ffmpeg,
 * turns it into JPEG frames and serves them as an MJPEG stream from MagicMirror's
 * own web server:  http://<mirror>:8080/MMM-TapoCamera/<id>.mjpg
 * ffmpeg only runs while at least one screen is watching.
 */
const NodeHelper = require("node_helper");
const cp = require("child_process");
const fs = require("fs");
const path = require("path");

const SOI = Buffer.from([0xff, 0xd8]);
const EOI = Buffer.from([0xff, 0xd9]);

module.exports = NodeHelper.create({
	start() {
		this.cams = {};
	},

	socketNotificationReceived(notification, payload) {
		if (notification !== "TAPO_CONFIG") return;
		const id = String(payload.id || "cam1").replace(/[^A-Za-z0-9_-]/g, "");
		if (this.cams[id]) return;
		this.register(id, this.withSecrets(id, payload));
	},

	// credentials may live in cameras.json (kept out of config.js, which browsers can read)
	withSecrets(id, cfg) {
		try {
			const file = JSON.parse(fs.readFileSync(path.join(__dirname, "cameras.json"), "utf8"));
			return Object.assign({}, cfg, file[id] || {});
		} catch (e) {
			return cfg;
		}
	},

	rtspUrl(cfg) {
		if (cfg.rtspUrl) return cfg.rtspUrl;
		const u = encodeURIComponent(cfg.username || "");
		const p = encodeURIComponent(cfg.password || "");
		return `rtsp://${u}:${p}@${cfg.ip}:554/${cfg.stream}`;
	},

	register(id, cfg) {
		const cam = { id, cfg, clients: new Set(), proc: null, buf: Buffer.alloc(0), idle: null, retry: null };
		this.cams[id] = cam;

		this.expressApp.get(`/MMM-TapoCamera/${id}.mjpg`, (req, res) => {
			res.writeHead(200, {
				"Content-Type": "multipart/x-mixed-replace; boundary=frame",
				"Cache-Control": "no-cache, no-store, must-revalidate",
				Pragma: "no-cache",
				Connection: "close"
			});
			cam.clients.add(res);
			clearTimeout(cam.idle);
			if (!cam.proc) this.startFfmpeg(cam);
			req.on("close", () => {
				cam.clients.delete(res);
				if (!cam.clients.size) {
					cam.idle = setTimeout(() => this.stopFfmpeg(cam), cam.cfg.idleTimeout * 1000);
				}
			});
		});
	},

	startFfmpeg(cam) {
		const c = cam.cfg;
		const args = [
			"-loglevel", "error",
			"-rtsp_transport", "tcp",
			"-i", this.rtspUrl(c),
			"-an",
			"-vf", `fps=${c.fps},scale=${c.width}:-2`,
			"-q:v", String(c.quality),
			"-f", "image2pipe",
			"-c:v", "mjpeg",
			"pipe:1"
		];
		cam.buf = Buffer.alloc(0);
		const proc = cp.spawn(c.ffmpegPath, args, { stdio: ["ignore", "pipe", "pipe"] });
		cam.proc = proc;

		proc.stdout.on("data", (chunk) => this.onData(cam, chunk));
		proc.stderr.on("data", (d) => {
			// never print the password
			const msg = d.toString().replace(/rtsp:\/\/[^@\s]*@/g, "rtsp://***@").trim();
			if (msg) console.error(`MMM-TapoCamera [${cam.id}] ffmpeg: ${msg}`);
		});
		proc.on("error", (e) => {
			cam.proc = null;
			const msg = e.code === "ENOENT" ? `ffmpeg not found ("${c.ffmpegPath}"). Install it: sudo apt install ffmpeg` : e.message;
			console.error(`MMM-TapoCamera [${cam.id}] ${msg}`);
			this.sendSocketNotification("TAPO_ERROR", { id: cam.id, message: msg });
		});
		proc.on("exit", () => {
			if (cam.proc !== proc) return;
			cam.proc = null;
			// camera dropped or rebooted: retry while someone is watching
			if (cam.clients.size) cam.retry = setTimeout(() => !cam.proc && cam.clients.size && this.startFfmpeg(cam), 5000);
		});
	},

	stopFfmpeg(cam) {
		clearTimeout(cam.retry);
		if (cam.proc) {
			const p = cam.proc;
			cam.proc = null;
			p.kill();
		}
	},

	// split the byte stream into whole JPEGs (FFD8 ... FFD9) and push each to every client
	onData(cam, chunk) {
		cam.buf = Buffer.concat([cam.buf, chunk]);
		for (;;) {
			const start = cam.buf.indexOf(SOI);
			if (start < 0) {
				cam.buf = Buffer.alloc(0);
				return;
			}
			const end = cam.buf.indexOf(EOI, start + 2);
			if (end < 0) {
				cam.buf = cam.buf.subarray(start);
				if (cam.buf.length > 8 * 1024 * 1024) cam.buf = Buffer.alloc(0);
				return;
			}
			const frame = cam.buf.subarray(start, end + 2);
			cam.buf = cam.buf.subarray(end + 2);
			const head = `--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${frame.length}\r\n\r\n`;
			cam.clients.forEach((res) => {
				if (res.writableNeedDrain) return; // slow client: drop frame
				res.write(head);
				res.write(frame);
				res.write("\r\n");
			});
		}
	}
});
